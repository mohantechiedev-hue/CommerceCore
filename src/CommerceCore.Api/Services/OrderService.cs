using CommerceCore.Api.Data;
using CommerceCore.Api.Dtos.Orders;
using CommerceCore.Api.Exceptions;
using CommerceCore.Api.Models;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using System.Collections.Concurrent;
using System.Data;

namespace CommerceCore.Api.Services;

/// <summary>
/// Order business rules implementation.
/// Handles transactional checkout, status lifecycle, and concurrency control.
/// </summary>
public class OrderService : IOrderService
{
    private readonly AppDbContext _db;
    private readonly ICartService _cartService;

    // Per-customer checkout lock to prevent duplicate orders from same cart.
    // NOTE: This protects only a single application instance.
    // For scaled-out deployments, replace with DB advisory lock (sp_getapplock).
    private static readonly ConcurrentDictionary<int, SemaphoreSlim> _checkoutLocks = new();

    public OrderService(AppDbContext db, ICartService cartService)
    {
        _db = db;
        _cartService = cartService;
    }

    public async Task<OrderResponse> CreateOrderAsync(int customerId, CancellationToken cancellationToken = default)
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

            // 2. Begin database transaction
            await using var transaction = await _db.Database.BeginTransactionAsync(cancellationToken);

            try
            {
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
                    UpdatedAtUtc = DateTime.UtcNow
                };

                _db.Orders.Add(order);

                // 7. Create OrderItem for each cart item (using data read in step 5)
                foreach (var data in orderItemsData)
                {
                    var orderItem = new OrderItem
                    {
                        OrderId = order.Id, // Will be set after SaveChanges, but EF Core handles this via navigation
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

                // 11. Reload Order with Items (no need to Include Product - snapshots are on OrderItem)
                var createdOrder = await _db.Orders
                    .AsNoTracking()
                    .Include(o => o.Items)
                    .FirstAsync(o => o.Id == order.Id, cancellationToken);

                // 12. Return OrderResponse
                return MapToOrderResponse(createdOrder);
            }
            catch
            {
                await transaction.RollbackAsync(cancellationToken);
                throw;
            }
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

    public async Task<PagedResponse<OrderResponse>> GetAllOrdersAsync(int page = 1, int pageSize = 20, string? status = null, CancellationToken cancellationToken = default)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 100);

        var query = _db.Orders
            .AsNoTracking();

        if (!string.IsNullOrWhiteSpace(status))
        {
            query = query.Where(o => o.Status == status);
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
                    foreach (var item in order.Items)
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

                // Reload and return
                var updatedOrder = await _db.Orders
                    .AsNoTracking()
                    .Include(o => o.Items)
                    .FirstAsync(o => o.Id == orderId, cancellationToken);

                return MapToOrderResponse(updatedOrder);
            }
            catch (DbUpdateConcurrencyException)
            {
                await transaction.RollbackAsync(cancellationToken);

                // Detach all tracked entities to start fresh on retry
                _db.ChangeTracker.Clear();

                if (attempt == maxRetries - 1)
                {
                    throw new InvalidOperationException("Order was modified concurrently. Please retry.");
                }
                // Retry loop will reload and re-validate
            }
            catch
            {
                await transaction.RollbackAsync(cancellationToken);
                throw;
            }
        }

        return null; // Should not reach here
    }

    // ========== Private Helpers ==========

    /// <summary>
    /// Reads product data and atomically deducts stock in a single query.
    /// Uses UPDLOCK/ROWLOCK for consistent read and conditional update.
    /// Returns (Name, Sku, Price, StockQuantity, IsActive, Success) or null if not found.
    /// Success = true means stock was deducted, false means insufficient stock.
    /// </summary>
    private async Task<(string Name, string Sku, decimal Price, int StockQuantity, bool IsActive, bool Success)?> ReadAndDeductStockAsync(int productId, int quantity, CancellationToken cancellationToken)
    {
        // First, atomically deduct stock conditionally
        var updateSql = @"
            UPDATE Products
            SET StockQuantity = StockQuantity - @quantity
            WHERE Id = @productId AND StockQuantity >= @quantity;";

        var updateParams = new[]
        {
            new SqlParameter("@productId", productId),
            new SqlParameter("@quantity", quantity)
        };

        // ExecuteSqlRawAsync runs within the current EF Core transaction
        var rowsAffected = await _db.Database.ExecuteSqlRawAsync(updateSql, updateParams, cancellationToken);
        var success = rowsAffected > 0;

        // Then read the product data with UPDLOCK/ROWLOCK for consistent snapshot
        var selectSql = @"
            SELECT Name, Sku, Price, StockQuantity, IsActive
            FROM Products WITH (UPDLOCK, ROWLOCK)
            WHERE Id = {0}";

        var products = await _db.Products
            .FromSqlRaw(selectSql, productId)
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
    /// Restores stock by adding quantity back to the product.
    /// </summary>
    private async Task RestoreStockAsync(int productId, int quantity, CancellationToken cancellationToken)
    {
        var sql = @"
            UPDATE Products
            SET StockQuantity = StockQuantity + @quantity
            WHERE Id = @productId";

        var parameters = new[]
        {
            new SqlParameter("@productId", productId),
            new SqlParameter("@quantity", quantity)
        };

        // Execute within the current transaction
        await _db.Database.ExecuteSqlRawAsync(sql, parameters, cancellationToken);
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
            UpdatedAtUtc = order.UpdatedAtUtc
        };
    }
}