using System.Collections.Concurrent;
using System.Data;
using System.Data.Common;
using System.Globalization;
using CommerceCore.Api.Data;
using CommerceCore.Api.Dtos.Orders;
using CommerceCore.Api.Exceptions;
using CommerceCore.Api.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

namespace CommerceCore.Api.Services;

/// <summary>
/// Order business rules implementation.
/// Handles transactional checkout, status lifecycle, and concurrency control.
/// </summary>
public class OrderService : IOrderService
{
    private readonly AppDbContext _db;
    private readonly ICartService _cartService;

    // Per-customer checkout lock to prevent duplicate orders from the same cart.
    // This is only a local optimization; the transaction-scoped database lock
    // acquired inside the checkout transaction is what serializes separate API
    // instances.
    private static readonly ConcurrentDictionary<int, SemaphoreSlim> _checkoutLocks = new();

    // Namespace for PostgreSQL's two-key advisory lock ("CCOR" in four bytes).
    private const int CheckoutAdvisoryLockNamespace = 0x43434F52;

    public OrderService(AppDbContext db, ICartService cartService)
    {
        _db = db;
        _cartService = cartService;
    }

    public async Task<OrderResponse> CreateOrderAsync(int customerId, int? shippingAddressId, CancellationToken cancellationToken = default)
    {
        // 1. Acquire per-customer checkout lock BEFORE reading cart
        var checkoutLock = _checkoutLocks.GetOrAdd(customerId, _ => new SemaphoreSlim(1, 1));
        var lockAcquired = false;

        try
        {
            lockAcquired = await checkoutLock.WaitAsync(TimeSpan.FromSeconds(30), cancellationToken);
            if (!lockAcquired)
            {
                throw new DuplicateCheckoutException();
            }

            // 2. Run the transaction inside EF Core's execution strategy so a
            // transient database failure can be retried. EnableRetryOnFailure
            // refuses user transactions that are not wrapped in this strategy.
            var strategy = _db.Database.CreateExecutionStrategy();

            return await strategy.ExecuteAsync(async () =>
            {
                // A retry starts from scratch: the previous attempt was rolled
                // back, so no tracked entity state may survive.
                _db.ChangeTracker.Clear();

                await using var transaction = await _db.Database.BeginTransactionAsync(cancellationToken);

                try
                {
                    // Serialize checkouts for this customer in the database as
                    // well, so separate API instances cannot both read the same
                    // cart and create duplicate orders.
                    await AcquireCheckoutSerializationLockAsync(customerId, cancellationToken);

                    // 3. Read latest cart state AFTER acquiring lock (never reuse pre-lock cart entity)
                    var cart = await _db.Carts
                        .Include(c => c.Items)
                            .ThenInclude(i => i.Product)
                        .FirstOrDefaultAsync(c => c.CustomerId == customerId, cancellationToken);

                    // 4. Throw CartEmptyException if no items
                    if (cart is null || cart.Items.Count == 0)
                    {
                        throw new CartEmptyException();
                    }

                    // 4b. Resolve the shipping address BEFORE touching stock, so a
                    // missing or unowned address cannot deduct stock. The address
                    // is snapshotted onto the order below.
                    var shippingAddress = await ResolveShippingAddressAsync(customerId, shippingAddressId, cancellationToken);

                    // 5. For each cart item, read product data CONSISTENTLY and deduct stock atomically
                    // Process product IDs in ascending order to reduce deadlock risk
                    var orderedItems = cart.Items.OrderBy(i => i.ProductId).ToList();
                    var orderItemsData = new List<(int ProductId, string ProductName, string ProductSku, decimal Price, int Quantity)>();

                    foreach (var cartItem in orderedItems)
                    {
                        // Read product and atomically deduct stock in a single query
                        var productData = await ReadAndDeductStockAsync(cartItem.ProductId, cartItem.Quantity, cancellationToken);

                        if (productData is null)
                        {
                            throw new KeyNotFoundException($"Product {cartItem.ProductId} not found.");
                        }

                        var (name, sku, price, stockQuantity, isActive, success) = productData.Value;

                        // Validate product.IsActive
                        if (!isActive)
                        {
                            throw new ProductNotActiveException(cartItem.ProductId);
                        }

                        // Check if stock deduction succeeded
                        if (!success)
                        {
                            throw new InsufficientStockException(cartItem.ProductId, cartItem.Quantity, stockQuantity + cartItem.Quantity);
                        }

                        // Store data for order item creation (using current product.Price at checkout)
                        orderItemsData.Add((cartItem.ProductId, name, sku, price, cartItem.Quantity));
                    }

                    // 6. Create Order entity
                    var subtotal = orderItemsData.Sum(d => d.Quantity * d.Price);
                    var order = new Order
                    {
                        CustomerId = customerId,
                        Status = OrderStatus.Pending,
                        Subtotal = subtotal,
                        CreatedAtUtc = DateTime.UtcNow,
                        UpdatedAtUtc = DateTime.UtcNow,
                        ShippingAddressLabel = shippingAddress.Label,
                        ShippingStreet = shippingAddress.Street,
                        ShippingCity = shippingAddress.City,
                        ShippingState = shippingAddress.State,
                        ShippingPostalCode = shippingAddress.PostalCode,
                        ShippingCountry = shippingAddress.Country
                    };

                    _db.Orders.Add(order);

                    // 7. Create OrderItem for each cart item (using data read in step 5)
                    foreach (var data in orderItemsData)
                    {
                        var orderItem = new OrderItem
                        {
                            OrderId = order.Id, // EF Core assigns the temporary key via the navigation
                            ProductId = data.ProductId,
                            ProductName = data.ProductName,
                            ProductSku = data.ProductSku,
                            Quantity = data.Quantity,
                            UnitPrice = data.Price
                        };
                        order.Items.Add(orderItem);
                    }

                    // 8. SaveChangesAsync (creates Order + OrderItems; Products already updated via raw SQL)
                    await _db.SaveChangesAsync(cancellationToken);

                    // 9. Clear cart using the same DbContext and transaction
                    await _cartService.ClearCartAsync(customerId, cancellationToken);

                    // 10. Commit transaction
                    await transaction.CommitAsync(cancellationToken);

                    // 11. Map the tracked order. Items have generated ids after
                    // SaveChanges, so no post-commit query is needed. Everything
                    // after the commit stays in memory, which keeps a transient
                    // retry safe (it only happens when the transaction rolled back).
                    return MapToOrderResponse(order);
                }
                catch
                {
                    await transaction.RollbackAsync(cancellationToken);
                    throw;
                }
            });
        }
        finally
        {
            // 13. Release checkout lock in finally block (guaranteed release even on exception)
            if (lockAcquired)
            {
                checkoutLock.Release();
            }
        }
    }

    public async Task<PagedResponse<OrderResponse>> GetMyOrdersAsync(int customerId, int page = 1, int pageSize = 20, CancellationToken cancellationToken = default)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 100);

        var query = _db.Orders
            .AsNoTracking()
            .Where(o => o.CustomerId == customerId)
            .Include(o => o.Items);

        var totalCount = await query.CountAsync(cancellationToken);

        var orders = await query
            .OrderByDescending(o => o.CreatedAtUtc)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync(cancellationToken);

        return new PagedResponse<OrderResponse>
        {
            Items = orders.Select(MapToOrderResponse).ToList(),
            Page = page,
            PageSize = pageSize,
            TotalCount = totalCount
        };
    }

    public async Task<OrderResponse?> GetMyOrderByIdAsync(int customerId, int orderId, CancellationToken cancellationToken = default)
    {
        var order = await _db.Orders
            .AsNoTracking()
            .Include(o => o.Items)
            .FirstOrDefaultAsync(o => o.Id == orderId && o.CustomerId == customerId, cancellationToken);

        return order is null ? null : MapToOrderResponse(order);
    }

    public async Task<OrderResponse?> CancelOrderAsync(int customerId, int orderId, CancellationToken cancellationToken = default)
    {
        const int maxRetries = 2;

        for (int attempt = 0; attempt < maxRetries; attempt++)
        {
            var strategy = _db.Database.CreateExecutionStrategy();

            try
            {
                return await strategy.ExecuteAsync<OrderResponse?>(async () =>
                {
                    _db.ChangeTracker.Clear();

                    await using var transaction = await _db.Database.BeginTransactionAsync(cancellationToken);

                    try
                    {
                        // Load Order with Items and Products (for stock restoration)
                        var order = await _db.Orders
                            .Include(o => o.Items)
                                .ThenInclude(i => i.Product)
                            .FirstOrDefaultAsync(o => o.Id == orderId && o.CustomerId == customerId, cancellationToken);

                        if (order is null)
                        {
                            return null;
                        }

                        // Validate that the order can be cancelled (Pending or Confirmed only)
                        if (!OrderStatus.IsCancellable(order.Status))
                        {
                            throw new InvalidOrderStatusTransitionException(order.Status, OrderStatus.Cancelled);
                        }

                        // Restore stock for each item
                        if (OrderStatus.RestoresStockOnCancellation(order.Status))
                        {
                            // Keep the same ascending product-id order as checkout
                            // to avoid lock-order deadlocks between cancellations.
                            foreach (var item in order.Items.OrderBy(i => i.ProductId))
                            {
                                await RestoreStockAsync(item.ProductId, item.Quantity, cancellationToken);
                            }
                        }

                        // Update status and timestamp
                        order.Status = OrderStatus.Cancelled;
                        order.UpdatedAtUtc = DateTime.UtcNow;

                        // SaveChangesAsync - EF Core includes RowVersion in WHERE clause
                        await _db.SaveChangesAsync(cancellationToken);

                        await transaction.CommitAsync(cancellationToken);

                        return MapToOrderResponse(order);
                    }
                    catch
                    {
                        await transaction.RollbackAsync(cancellationToken);
                        throw;
                    }
                });
            }
            catch (DbUpdateConcurrencyException)
            {
                _db.ChangeTracker.Clear();

                if (attempt == maxRetries - 1)
                {
                    throw new InvalidOperationException("Order was modified concurrently. Please retry.");
                }
            }
        }

        return null; // Should not reach here
    }

    public async Task<PagedResponse<OrderResponse>> GetAllOrdersAsync(int page = 1, int pageSize = 20, string? status = null, string? search = null, CancellationToken cancellationToken = default)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 100);

        var query = _db.Orders
            .AsNoTracking();

        if (!string.IsNullOrWhiteSpace(status))
        {
            query = query.Where(o => o.Status == status);
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            // Order numbers are the numeric order ids. Accept a leading "#"
            // and surrounding spaces, then match an exact id or a partial
            // number using parameterised LINQ (never concatenated SQL).
            var orderNumber = search.Trim();
            if (orderNumber.StartsWith('#'))
            {
                orderNumber = orderNumber[1..].Trim();
            }

            if (orderNumber.Length == 0)
            {
                query = query.Where(_ => false);
            }
            else if (int.TryParse(orderNumber, out var exactOrderId))
            {
                query = query.Where(o =>
                    o.Id == exactOrderId || o.Id.ToString().Contains(orderNumber));
            }
            else
            {
                query = query.Where(o => o.Id.ToString().Contains(orderNumber));
            }
        }

        query = query.Include(o => o.Items);

        var totalCount = await query.CountAsync(cancellationToken);

        var orders = await query
            .OrderByDescending(o => o.CreatedAtUtc)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync(cancellationToken);

        return new PagedResponse<OrderResponse>
        {
            Items = orders.Select(MapToOrderResponse).ToList(),
            Page = page,
            PageSize = pageSize,
            TotalCount = totalCount
        };
    }

    public async Task<OrderResponse?> GetOrderByIdAdminAsync(int orderId, CancellationToken cancellationToken = default)
    {
        var order = await _db.Orders
            .AsNoTracking()
            .Include(o => o.Items)
            .FirstOrDefaultAsync(o => o.Id == orderId, cancellationToken);

        return order is null ? null : MapToOrderResponse(order);
    }

    public async Task<OrderResponse?> UpdateOrderStatusAsync(int orderId, string newStatus, CancellationToken cancellationToken = default)
    {
        // Validate that newStatus is a known status
        if (!OrderStatus.All.Contains(newStatus))
        {
            throw new InvalidOrderStatusTransitionException("Unknown", newStatus);
        }

        const int maxRetries = 2;

        for (int attempt = 0; attempt < maxRetries; attempt++)
        {
            // Each attempt runs inside EF Core's execution strategy: enabling
            // transient retries makes user transactions outside the strategy
            // illegal, and a retry must start from a clean change tracker.
            var strategy = _db.Database.CreateExecutionStrategy();

            try
            {
                return await strategy.ExecuteAsync<OrderResponse?>(async () =>
                {
                    _db.ChangeTracker.Clear();

                    await using var transaction = await _db.Database.BeginTransactionAsync(cancellationToken);

                    try
                    {
                        // Load Order with Items and Products (for stock restoration)
                        // EF Core tracks RowVersion for optimistic concurrency
                        var order = await _db.Orders
                            .Include(o => o.Items)
                                .ThenInclude(i => i.Product)
                            .FirstOrDefaultAsync(o => o.Id == orderId, cancellationToken);

                        if (order is null)
                        {
                            return null;
                        }

                        // Validate transition against the just-loaded Order.Status (latest persisted)
                        if (!IsValidTransition(order.Status, newStatus))
                        {
                            throw new InvalidOrderStatusTransitionException(order.Status, newStatus);
                        }

                        // If cancelling from Pending or Confirmed, restore stock
                        if (newStatus == OrderStatus.Cancelled && OrderStatus.RestoresStockOnCancellation(order.Status))
                        {
                            foreach (var item in order.Items.OrderBy(i => i.ProductId))
                            {
                                await RestoreStockAsync(item.ProductId, item.Quantity, cancellationToken);
                            }
                        }

                        // Update status and timestamp
                        order.Status = newStatus;
                        order.UpdatedAtUtc = DateTime.UtcNow;

                        // SaveChangesAsync - EF Core includes RowVersion in WHERE clause
                        await _db.SaveChangesAsync(cancellationToken);

                        await transaction.CommitAsync(cancellationToken);

                        // Map the tracked order (items are already loaded), so a
                        // failure after the commit cannot replay the transaction.
                        return MapToOrderResponse(order);
                    }
                    catch
                    {
                        await transaction.RollbackAsync(cancellationToken);
                        throw;
                    }
                });
            }
            catch (DbUpdateConcurrencyException)
            {
                // Optimistic concurrency is not transient: leave the retry to
                // this loop, which reloads and re-validates the transition.
                _db.ChangeTracker.Clear();

                if (attempt == maxRetries - 1)
                {
                    throw new InvalidOperationException("Order was modified concurrently. Please retry.");
                }
                // Retry loop will reload and re-validate
            }
        }

        return null; // Should not reach here
    }

    // ========== Private Helpers ==========

    /// <summary>
    /// Resolves the address to snapshot onto the order.
    /// <para>
    /// Rules (always scoped to the authenticated customer):
    /// 1. An explicit id must exist AND belong to the customer.
    /// 2. Otherwise the default address is used.
    /// 3. Otherwise the customer's only address is used.
    /// 4. Otherwise checkout is rejected with a clear error.
    /// </para>
    /// </summary>
    private async Task<Address> ResolveShippingAddressAsync(
        int customerId,
        int? shippingAddressId,
        CancellationToken cancellationToken)
    {
        if (shippingAddressId.HasValue)
        {
            var selected = await _db.Addresses
                .AsNoTracking()
                .FirstOrDefaultAsync(
                    a => a.Id == shippingAddressId.Value && a.CustomerId == customerId,
                    cancellationToken);

            if (selected is null)
            {
                // Same response whether the address is missing or belongs to
                // another customer: never confirm which one it is.
                throw new AddressNotFoundException();
            }

            return selected;
        }

        var addresses = await _db.Addresses
            .AsNoTracking()
            .Where(a => a.CustomerId == customerId)
            .OrderByDescending(a => a.IsDefault)
            .ThenBy(a => a.CreatedAtUtc)
            .ToListAsync(cancellationToken);

        if (addresses.Count == 0)
        {
            throw new AddressRequiredException();
        }

        var defaultAddress = addresses.FirstOrDefault(a => a.IsDefault);
        if (defaultAddress is not null)
        {
            return defaultAddress;
        }

        if (addresses.Count == 1)
        {
            return addresses[0];
        }

        // Several addresses but no default: require the customer to pick one
        // instead of guessing on their behalf.
        throw new AddressRequiredException("Please select a delivery address before placing your order.");
    }

    /// <summary>
    /// Acquires a transaction-scoped database lock for the customer's checkout.
    /// SQL Server uses sp_getapplock; PostgreSQL uses pg_advisory_xact_lock.
    /// Both locks are released automatically on commit or rollback.
    /// </summary>
    private async Task AcquireCheckoutSerializationLockAsync(
        int customerId,
        CancellationToken cancellationToken)
    {
        if (_db.Database.IsNpgsql())
        {
            await using var command = await CreateCheckoutCommandAsync(
                "SELECT pg_advisory_xact_lock(@lockNamespace, @customerId);",
                cancellationToken,
                ("@lockNamespace", CheckoutAdvisoryLockNamespace),
                ("@customerId", customerId));
            await command.ExecuteNonQueryAsync(cancellationToken);
            return;
        }

        var resource = $"CommerceCore:Checkout:Customer:{customerId}";
        await using var sqlServerCommand = await CreateCheckoutCommandAsync(
            """
            DECLARE @lockResult int;
            EXEC @lockResult = sp_getapplock
                @Resource = @resource,
                @LockMode = 'Exclusive',
                @LockOwner = 'Transaction',
                @LockTimeout = 30000;
            SELECT @lockResult;
            """,
            cancellationToken,
            ("@resource", resource));

        var result = await sqlServerCommand.ExecuteScalarAsync(cancellationToken);
        if (result is null ||
            result == DBNull.Value ||
            Convert.ToInt32(result, CultureInfo.InvariantCulture) < 0)
        {
            throw new DuplicateCheckoutException();
        }
    }

    /// <summary>
    /// Reads product data and atomically deducts stock.
    /// Returns (Name, Sku, Price, StockQuantity, IsActive, Success) or null if not found.
    /// Success = true means stock was deducted, false means insufficient stock.
    /// </summary>
    private Task<(string Name, string Sku, decimal Price, int StockQuantity, bool IsActive, bool Success)?> ReadAndDeductStockAsync(
        int productId,
        int quantity,
        CancellationToken cancellationToken)
    {
        return _db.Database.IsNpgsql()
            ? ReadAndDeductStockPostgreSqlAsync(productId, quantity, cancellationToken)
            : ReadAndDeductStockSqlServerAsync(productId, quantity, cancellationToken);
    }

    /// <summary>
    /// SQL Server checkout keeps the conditional update followed by a
    /// UPDLOCK/ROWLOCK read so the product snapshot matches the deducted row.
    /// </summary>
    private async Task<(string Name, string Sku, decimal Price, int StockQuantity, bool IsActive, bool Success)?> ReadAndDeductStockSqlServerAsync(
        int productId,
        int quantity,
        CancellationToken cancellationToken)
    {
        // First, atomically deduct stock conditionally.
        var rowsAffected = await _db.Database.ExecuteSqlInterpolatedAsync(
            $"""
            UPDATE Products
            SET StockQuantity = StockQuantity - {quantity}
            WHERE Id = {productId} AND StockQuantity >= {quantity};
            """,
            cancellationToken);
        var success = rowsAffected > 0;

        // Then read the product data with UPDLOCK/ROWLOCK for a consistent snapshot.
        var products = await _db.Products
            .FromSqlInterpolated(
                $"""
                SELECT Name, Sku, Price, StockQuantity, IsActive
                FROM Products WITH (UPDLOCK, ROWLOCK)
                WHERE Id = {productId}
                """)
            .Select(p => new { p.Name, p.Sku, p.Price, p.StockQuantity, p.IsActive })
            .ToListAsync(cancellationToken);

        var product = products.FirstOrDefault();
        if (product is not null)
        {
            return (product.Name, product.Sku, product.Price, product.StockQuantity, product.IsActive, success);
        }

        return null;
    }

    /// <summary>
    /// PostgreSQL checkout uses UPDATE ... RETURNING. The conditional update
    /// is the oversell guard and holds a row lock until commit or rollback, so
    /// the returned product snapshot is consistent with the deducted stock.
    /// </summary>
    private async Task<(string Name, string Sku, decimal Price, int StockQuantity, bool IsActive, bool Success)?> ReadAndDeductStockPostgreSqlAsync(
        int productId,
        int quantity,
        CancellationToken cancellationToken)
    {
        await using (var command = await CreateCheckoutCommandAsync(
            """
            UPDATE "Products"
            SET "StockQuantity" = "StockQuantity" - @quantity
            WHERE "Id" = @productId AND "StockQuantity" >= @quantity
            RETURNING "Name", "Sku", "Price", "StockQuantity", "IsActive";
            """,
            cancellationToken,
            ("@productId", productId),
            ("@quantity", quantity)))
        {
            await using var reader = await command.ExecuteReaderAsync(cancellationToken);
            if (await reader.ReadAsync(cancellationToken))
            {
                return (
                    reader.GetString(0),
                    reader.GetString(1),
                    reader.GetDecimal(2),
                    reader.GetInt32(3),
                    reader.GetBoolean(4),
                    true);
            }
        }

        // No row was deducted: the product is missing or has insufficient
        // stock. Read under a row lock so the error report uses current data.
        await using (var diagnostic = await CreateCheckoutCommandAsync(
            """
            SELECT "Name", "Sku", "Price", "StockQuantity", "IsActive"
            FROM "Products"
            WHERE "Id" = @productId
            FOR UPDATE;
            """,
            cancellationToken,
            ("@productId", productId)))
        {
            await using var reader = await diagnostic.ExecuteReaderAsync(cancellationToken);
            if (await reader.ReadAsync(cancellationToken))
            {
                return (
                    reader.GetString(0),
                    reader.GetString(1),
                    reader.GetDecimal(2),
                    reader.GetInt32(3),
                    reader.GetBoolean(4),
                    false);
            }
        }

        return null;
    }

    /// <summary>
    /// Restores stock by adding quantity back to the product.
    /// </summary>
    private Task RestoreStockAsync(int productId, int quantity, CancellationToken cancellationToken)
    {
        if (_db.Database.IsNpgsql())
        {
            return _db.Database.ExecuteSqlInterpolatedAsync(
                $"UPDATE \"Products\" SET \"StockQuantity\" = \"StockQuantity\" + {quantity} WHERE \"Id\" = {productId}",
                cancellationToken);
        }

        return _db.Database.ExecuteSqlInterpolatedAsync(
            $"UPDATE Products SET StockQuantity = StockQuantity + {quantity} WHERE Id = {productId}",
            cancellationToken);
    }

    /// <summary>
    /// Creates a parameterised command on the current EF Core connection and
    /// transaction using the active provider's own parameter types.
    /// </summary>
    private async Task<DbCommand> CreateCheckoutCommandAsync(
        string sql,
        CancellationToken cancellationToken,
        params (string Name, object Value)[] parameters)
    {
        var connection = _db.Database.GetDbConnection();
        if (connection.State != ConnectionState.Open)
        {
            await connection.OpenAsync(cancellationToken);
        }

        var command = connection.CreateCommand();
        command.Transaction = _db.Database.CurrentTransaction?.GetDbTransaction();
        command.CommandText = sql;
        command.CommandTimeout = 30;

        foreach (var (name, value) in parameters)
        {
            var parameter = command.CreateParameter();
            parameter.ParameterName = name;
            parameter.Value = value;
            command.Parameters.Add(parameter);
        }

        return command;
    }

    /// <summary>
    /// Validates if a status transition is allowed.
    /// </summary>
    private static bool IsValidTransition(string currentStatus, string newStatus)
    {
        return (currentStatus, newStatus) switch
        {
            (OrderStatus.Pending, OrderStatus.Confirmed) => true,
            (OrderStatus.Pending, OrderStatus.Cancelled) => true,
            (OrderStatus.Confirmed, OrderStatus.Shipped) => true,
            (OrderStatus.Confirmed, OrderStatus.Cancelled) => true,
            (OrderStatus.Shipped, OrderStatus.Delivered) => true,
            _ => false
        };
    }

    private static OrderResponse MapToOrderResponse(Order order)
    {
        return new OrderResponse
        {
            Id = order.Id,
            CustomerId = order.CustomerId,
            Status = order.Status,
            Subtotal = order.Subtotal,
            Items = order.Items?
                .Select(i => new OrderItemResponse
                {
                    Id = i.Id,
                    ProductId = i.ProductId,
                    ProductName = i.ProductName,
                    ProductSku = i.ProductSku,
                    Quantity = i.Quantity,
                    UnitPrice = i.UnitPrice
                })
                .ToList() ?? [],
            CreatedAtUtc = order.CreatedAtUtc,
            UpdatedAtUtc = order.UpdatedAtUtc,
            ShippingAddress = MapShippingAddress(order)
        };
    }

    /// <summary>
    /// Builds the address snapshot DTO, or null for historical orders that
    /// predate address snapshots.
    /// </summary>
    private static OrderAddressResponse? MapShippingAddress(Order order)
    {
        if (order.ShippingStreet is null)
        {
            return null;
        }

        return new OrderAddressResponse
        {
            Label = order.ShippingAddressLabel ?? string.Empty,
            Street = order.ShippingStreet,
            City = order.ShippingCity ?? string.Empty,
            State = order.ShippingState ?? string.Empty,
            PostalCode = order.ShippingPostalCode ?? string.Empty,
            Country = order.ShippingCountry ?? string.Empty
        };
    }
}