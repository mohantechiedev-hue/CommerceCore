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

    // Shipping address snapshot. The address is copied onto the order at
    // checkout time, so later edits or deletion of the saved address never
    // rewrite order history. Null for orders placed before this feature.
    public string? ShippingAddressLabel { get; set; }

    public string? ShippingStreet { get; set; }

    public string? ShippingCity { get; set; }

    public string? ShippingState { get; set; }

    public string? ShippingPostalCode { get; set; }

    public string? ShippingCountry { get; set; }

    /// <summary>
    /// Row version for optimistic concurrency control on status updates.
    /// Updated automatically by SQL Server on each modification.
    /// </summary>
    public byte[] RowVersion { get; set; } = [];

    // Navigation properties
    public ICollection<OrderItem> Items { get; set; } = new List<OrderItem>();

    public Customer Customer { get; set; } = null!;
}