namespace CommerceCore.Api.Dtos.Cart;

/// <summary>
/// Response representation of a customer's cart.
/// </summary>
public class CartResponse
{
    public int Id { get; set; }

    public int CustomerId { get; set; }

    public IReadOnlyList<CartItemResponse> Items { get; set; } = [];

    /// <summary>
    /// Sum of all line totals (Quantity * CurrentPrice for each item).
    /// </summary>
    public decimal Subtotal { get; set; }

    /// <summary>
    /// Total number of product units in the cart (sum of all quantities).
    /// </summary>
    public int ItemCount { get; set; }

    /// <summary>
    /// Number of distinct products in the cart (number of cart items).
    /// </summary>
    public int UniqueItemCount { get; set; }
}