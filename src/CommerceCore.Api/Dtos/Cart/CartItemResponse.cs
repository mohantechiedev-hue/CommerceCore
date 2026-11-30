namespace CommerceCore.Api.Dtos.Cart;

/// <summary>
/// Response representation of a cart item.
/// Includes both the price snapshot (unitPrice) and the current product price (currentPrice).
/// Line total is always calculated using the current price.
/// </summary>
public class CartItemResponse
{
    public int Id { get; set; }

    public int ProductId { get; set; }

    public string ProductName { get; set; } = string.Empty;

    public string ProductSku { get; set; } = string.Empty;

    public int Quantity { get; set; }

    /// <summary>
    /// The product price at the time this item was added to the cart.
    /// This is a snapshot for audit purposes.
    /// </summary>
    public decimal UnitPrice { get; set; }

    /// <summary>
    /// The product's current price from the catalogue.
    /// Used to calculate lineTotal.
    /// </summary>
    public decimal CurrentPrice { get; set; }

    /// <summary>
    /// Line total = Quantity * CurrentPrice.
    /// </summary>
    public decimal LineTotal { get; set; }
}