using CommerceCore.Api.Data;
using CommerceCore.Api.Dtos.Cart;
using CommerceCore.Api.Exceptions;
using CommerceCore.Api.Models;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace CommerceCore.Api.Services;

/// <summary>
/// Shopping cart business rules implementation.
/// <para>
/// Handles item deduplication, stock validation, and cart totals.
/// Uses the current product price for totals but stores a price snapshot
/// on each cart item for audit purposes.
/// </para>
/// </summary>
public class CartService : ICartService
{
    private readonly AppDbContext _db;

    public CartService(AppDbContext db)
    {
        _db = db;
    }

    public async Task<CartResponse> GetOrCreateCartAsync(int customerId, CancellationToken cancellationToken = default)
    {
        // Try to get existing cart with items and their products
        var cart = await _db.Carts
            .AsNoTracking()
            .Where(c => c.CustomerId == customerId)
            .Include(c => c.Items)
                .ThenInclude(i => i.Product)
            .FirstOrDefaultAsync(cancellationToken);

        if (cart is null)
        {
            // Create a new empty cart (with retry for concurrent creation)
            cart = await GetOrCreateCartEntityAsync(customerId, cancellationToken);

            // Return empty cart response
            return new CartResponse
            {
                Id = cart.Id,
                CustomerId = cart.CustomerId,
                Items = [],
                Subtotal = 0,
                ItemCount = 0,
                UniqueItemCount = 0
            };
        }

        return BuildCartResponse(cart);
    }

    public async Task<CartItemResponse> AddItemAsync(int customerId, AddCartItemRequest request, CancellationToken cancellationToken = default)
    {
        // Get or create the cart
        var cart = await GetOrCreateCartEntityAsync(customerId, cancellationToken);

        // Get the product and validate
        var product = await _db.Products
            .AsNoTracking()
            .FirstOrDefaultAsync(p => p.Id == request.ProductId && p.IsActive, cancellationToken);

        if (product is null)
        {
            // Check if product exists but is inactive
            var inactiveProduct = await _db.Products
                .AsNoTracking()
                .FirstOrDefaultAsync(p => p.Id == request.ProductId, cancellationToken);

            if (inactiveProduct is not null)
            {
                throw new ProductNotActiveException(request.ProductId);
            }

            throw new KeyNotFoundException($"Product {request.ProductId} not found.");
        }

        // Try to add/update the item with retry logic for concurrent additions
        // We use a loop with multiple attempts to handle the race condition
        // where multiple requests try to add the same product simultaneously.
        // MaxAttempts = 10 should handle typical concurrent scenarios.
        const int MaxAttempts = 10;

        for (int attempt = 0; attempt < MaxAttempts; attempt++)
        {
            // Re-read the existing item and current stock on each attempt
            var existingItem = await _db.CartItems
                .FirstOrDefaultAsync(i => i.CartId == cart.Id && i.ProductId == request.ProductId, cancellationToken);

            // Refresh product to get latest stock (in case it changed)
            var currentProduct = await _db.Products
                .AsNoTracking()
                .FirstOrDefaultAsync(p => p.Id == product.Id, cancellationToken);

            if (currentProduct is null || !currentProduct.IsActive)
            {
                throw new ProductNotActiveException(product.Id);
            }

            int existingQuantity = existingItem?.Quantity ?? 0;
            int totalRequestedQuantity = existingQuantity + request.Quantity;

            // Validate stock against current stock
            if (totalRequestedQuantity > currentProduct.StockQuantity)
            {
                throw new InsufficientStockException(
                    currentProduct.Id,
                    totalRequestedQuantity,
                    currentProduct.StockQuantity);
            }

            if (existingItem is not null)
            {
                // Product already in cart: increment quantity
                // Use optimistic concurrency via DbUpdateConcurrencyException handling
                existingItem.Quantity = totalRequestedQuantity;

                try
                {
                    await _db.SaveChangesAsync(cancellationToken);
                }
                catch (DbUpdateConcurrencyException)
                {
                    // Another request modified the same item concurrently.
                    // Detach and retry the loop to re-read and re-apply.
                    _db.Entry(existingItem).State = EntityState.Detached;
                    continue;
                }

                // Reload with product for response
                var updatedItem = await _db.CartItems
                    .AsNoTracking()
                    .Include(i => i.Product)
                    .FirstAsync(i => i.Id == existingItem.Id, cancellationToken);

                return BuildItemResponse(updatedItem);
            }
            else
            {
                // New item: create with current product price as snapshot
                var newItem = new CartItem
                {
                    CartId = cart.Id,
                    ProductId = currentProduct.Id,
                    Quantity = request.Quantity,
                    UnitPrice = currentProduct.Price, // Price snapshot at time of add
                    CreatedAtUtc = DateTime.UtcNow
                };

                _db.CartItems.Add(newItem);

                try
                {
                    await _db.SaveChangesAsync(cancellationToken);
                }
                catch (DbUpdateException ex) when (IsUniqueConstraintViolation(ex))
                {
                    // Race condition: another request added the same product concurrently.
                    // The unique index on (CartId, ProductId) was violated.
                    // Detach the failed entity and retry the loop (will find existing item).
                    _db.Entry(newItem).State = EntityState.Detached;
                    continue;
                }

                // Reload with product for response
                var createdItem = await _db.CartItems
                    .AsNoTracking()
                    .Include(i => i.Product)
                    .FirstAsync(i => i.Id == newItem.Id, cancellationToken);

                return BuildItemResponse(createdItem);
            }
        }

        // If we exhausted retries, something unexpected happened
        throw new InvalidOperationException("Failed to add item to cart after retries due to concurrent modifications.");
    }

    public async Task<CartItemResponse?> UpdateItemAsync(int customerId, int itemId, UpdateCartItemRequest request, CancellationToken cancellationToken = default)
    {
        // Use a retry loop for concurrent updates (last-write-wins with retry)
        const int MaxAttempts = 10;

        for (int attempt = 0; attempt < MaxAttempts; attempt++)
        {
            // Get the cart item and verify ownership (fresh read each attempt)
            var cartItem = await _db.CartItems
                .Include(i => i.Product)
                .FirstOrDefaultAsync(i => i.Id == itemId && i.Cart.CustomerId == customerId, cancellationToken);

            if (cartItem is null)
            {
                return null; // Not found or not owned by this customer
            }

            // Validate product is still active
            if (!cartItem.Product.IsActive)
            {
                throw new ProductNotActiveException(cartItem.ProductId);
            }

            // Validate stock: new quantity <= available stock
            if (request.Quantity > cartItem.Product.StockQuantity)
            {
                throw new InsufficientStockException(
                    cartItem.ProductId,
                    request.Quantity,
                    cartItem.Product.StockQuantity);
            }

            cartItem.Quantity = request.Quantity;

            try
            {
                await _db.SaveChangesAsync(cancellationToken);
            }
            catch (DbUpdateConcurrencyException)
            {
                // Another request modified the same item concurrently.
                // Detach and retry the loop to re-read and re-apply.
                _db.Entry(cartItem).State = EntityState.Detached;
                continue;
            }

            // Reload for response (in case product price changed)
            var updatedItem = await _db.CartItems
                .AsNoTracking()
                .Include(i => i.Product)
                .FirstAsync(i => i.Id == cartItem.Id, cancellationToken);

            return BuildItemResponse(updatedItem);
        }

        throw new InvalidOperationException("Failed to update cart item after retries due to concurrent modifications.");
    }

    public async Task<bool> RemoveItemAsync(int customerId, int itemId, CancellationToken cancellationToken = default)
    {
        var cartItem = await _db.CartItems
            .FirstOrDefaultAsync(i => i.Id == itemId && i.Cart.CustomerId == customerId, cancellationToken);

        if (cartItem is null)
        {
            return false;
        }

        _db.CartItems.Remove(cartItem);
        await _db.SaveChangesAsync(cancellationToken);
        return true;
    }

    public async Task ClearCartAsync(int customerId, CancellationToken cancellationToken = default)
    {
        var cart = await _db.Carts
            .Include(c => c.Items)
            .FirstOrDefaultAsync(c => c.CustomerId == customerId, cancellationToken);

        if (cart is null)
        {
            return; // No cart to clear
        }

        _db.CartItems.RemoveRange(cart.Items);
        await _db.SaveChangesAsync(cancellationToken);
    }

    // ========== Private Helpers ==========

    /// <summary>
    /// Gets the cart entity (tracked) for the customer, creating it if it doesn't exist.
    /// Handles concurrent creation via unique index retry.
    /// </summary>
    private async Task<Cart> GetOrCreateCartEntityAsync(int customerId, CancellationToken cancellationToken)
    {
        for (int attempt = 0; attempt < 2; attempt++)
        {
            var cart = await _db.Carts
                .FirstOrDefaultAsync(c => c.CustomerId == customerId, cancellationToken);

            if (cart is not null)
            {
                return cart;
            }

            // No cart exists, try to create one
            cart = new Cart
            {
                CustomerId = customerId,
                CreatedAtUtc = DateTime.UtcNow
            };
            _db.Carts.Add(cart);

            try
            {
                await _db.SaveChangesAsync(cancellationToken);
                return cart;
            }
            catch (DbUpdateException ex) when (IsUniqueConstraintViolation(ex, "IX_Carts_CustomerId"))
            {
                // Another request created the cart concurrently.
                // Detach and retry to find the existing cart.
                _db.Entry(cart).State = EntityState.Detached;
            }
        }

        // If we get here, something unexpected happened
        throw new InvalidOperationException("Failed to get or create cart after retries due to concurrent modifications.");
    }

    /// <summary>
    /// Checks if a DbUpdateException was caused by a unique constraint violation.
    /// For SQL Server, error number 2601 (unique index) or 2627 (unique constraint/PK).
    /// </summary>
    private static bool IsUniqueConstraintViolation(DbUpdateException ex)
    {
        if (ex.InnerException is SqlException sqlEx)
        {
            // 2601 = Cannot insert duplicate key row in object with unique index
            // 2627 = Violation of UNIQUE KEY / PRIMARY KEY constraint
            return sqlEx.Number == 2601 || sqlEx.Number == 2627;
        }
        return false;
    }

    /// <summary>
    /// Checks if a DbUpdateException was caused by a specific unique constraint violation.
    /// </summary>
    private static bool IsUniqueConstraintViolation(DbUpdateException ex, string indexName)
    {
        if (ex.InnerException is SqlException sqlEx)
        {
            // Check for unique constraint violations and verify the constraint name if possible
            if (sqlEx.Number == 2601 || sqlEx.Number == 2627)
            {
                // The error message contains the constraint/index name
                return sqlEx.Message.Contains(indexName, StringComparison.OrdinalIgnoreCase);
            }
        }
        return false;
    }

    private static CartItemResponse BuildItemResponse(CartItem item)
    {
        var currentPrice = item.Product?.Price ?? 0m;
        return new CartItemResponse
        {
            Id = item.Id,
            ProductId = item.ProductId,
            ProductName = item.Product?.Name ?? string.Empty,
            ProductSku = item.Product?.Sku ?? string.Empty,
            Quantity = item.Quantity,
            UnitPrice = item.UnitPrice,
            CurrentPrice = currentPrice,
            LineTotal = item.Quantity * currentPrice
        };
    }

    private static CartResponse BuildCartResponse(Cart cart)
    {
        var items = cart.Items?
            .Where(i => i.Product != null)
            .Select(BuildItemResponse)
            .ToList() ?? [];

        return new CartResponse
        {
            Id = cart.Id,
            CustomerId = cart.CustomerId,
            Items = items,
            Subtotal = items.Sum(i => i.LineTotal),
            ItemCount = items.Sum(i => i.Quantity),
            UniqueItemCount = items.Count
        };
    }
}