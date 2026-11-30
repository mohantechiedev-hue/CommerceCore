namespace CommerceCore.Api.Models;

/// <summary>
/// An order placed by a customer. Mapped to the [Orders] table.
/// </summary>
public class Order
{
    public int Id { get; set; }

    public int CustomerId { get; set; }

    /// <summary>
    /// Current status of the order. One of the <see cref="OrderStatus"/> constants.
    /// </summary>
    public string Status { get; set; } = OrderStatus.Pending;

    /// <summary>
    /// Order total calculated from order item snapshots at checkout time.
    /// </summary>
    public decimal Subtotal { get; set; }

    public DateTime CreatedAtUtc { get; set; }

    public DateTime UpdatedAtUtc { get; set; }

    /// <summary>
    /// Row version for optimistic concurrency control on status updates.
    /// Updated automatically by SQL Server on each modification.
    /// </summary>
    public byte[] RowVersion { get; set; } = [];

    // Navigation properties
    public ICollection<OrderItem> Items { get; set; } = new List<OrderItem>();

    public Customer Customer { get; set; } = null!;
}