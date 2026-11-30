using CommerceCore.Api.Dtos.Cart;

namespace CommerceCore.Api.Services;

/// <summary>
/// Shopping cart business rules: item management, stock validation, and totals.
/// Data access goes through <see cref="AppDbContext"/>.
/// </summary>
public interface ICartService
{
    /// <summary>
    /// Gets the current customer's cart. Creates an empty cart if one doesn't exist.
    /// </summary>
    Task<CartResponse> GetOrCreateCartAsync(int customerId, CancellationToken cancellationToken = default);

    /// <summary>
    /// Adds a product to the cart. If the product already exists in the cart,
    /// the quantity is increased instead of creating a duplicate item.
    /// </summary>
    Task<CartItemResponse> AddItemAsync(int customerId, AddCartItemRequest request, CancellationToken cancellationToken = default);

    /// <summary>
    /// Updates the quantity of a cart item.
    /// </summary>
    Task<CartItemResponse?> UpdateItemAsync(int customerId, int itemId, UpdateCartItemRequest request, CancellationToken cancellationToken = default);

    /// <summary>
    /// Removes a specific item from the cart.
    /// </summary>
    Task<bool> RemoveItemAsync(int customerId, int itemId, CancellationToken cancellationToken = default);

    /// <summary>
    /// Clears all items from the cart.
    /// </summary>
    Task ClearCartAsync(int customerId, CancellationToken cancellationToken = default);
}