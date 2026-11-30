namespace CommerceCore.Api.Models;

/// <summary>
/// A line item in a shopping cart. Mapped to the [CartItems] table.
/// Each item represents one product with a specific quantity.
/// </summary>
public class CartItem
{
    public int Id { get; set; }

    public int CartId { get; set; }

    public int ProductId { get; set; }

    public int Quantity { get; set; }

    /// <summary>
    /// The product price at the time this item was added to the cart.
    /// Kept for audit purposes. Cart totals are calculated using the
    /// current product price (see <see cref="CartResponse"/>).
    /// </summary>
    public decimal UnitPrice { get; set; }

    public DateTime CreatedAtUtc { get; set; }

    /// <summary>
    /// Row version for optimistic concurrency control.
    /// Updated automatically by SQL Server on each modification.
    /// </summary>
    public byte[] RowVersion { get; set; } = [];

    // Navigation properties
    public Cart Cart { get; set; } = null!;

    public Product Product { get; set; } = null!;
}