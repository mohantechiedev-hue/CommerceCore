namespace CommerceCore.Api.Models;

/// <summary>
/// A customer's shopping cart. Mapped to the [Carts] table.
/// Each customer has exactly one active cart.
/// </summary>
public class Cart
{
    public int Id { get; set; }

    public int CustomerId { get; set; }

    public DateTime CreatedAtUtc { get; set; }

    // Navigation property
    public ICollection<CartItem> Items { get; set; } = new List<CartItem>();

    // Navigation property (not mapped, for convenience)
    public Customer Customer { get; set; } = null!;
}