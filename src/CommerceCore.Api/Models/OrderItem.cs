namespace CommerceCore.Api.Models;

/// <summary>
/// A line item in an order. Mapped to the [OrderItems] table.
/// Contains snapshots of product data at the time of checkout.
/// </summary>
public class OrderItem
{
    public int Id { get; set; }

    public int OrderId { get; set; }

    public int ProductId { get; set; }

    /// <summary>
    /// Product name at the time of checkout (snapshot).
    /// Preserved even if the product is later renamed.
    /// </summary>
    public string ProductName { get; set; } = string.Empty;

    /// <summary>
    /// Product SKU at the time of checkout (snapshot).
    /// Preserved even if the product is later modified.
    /// </summary>
    public string ProductSku { get; set; } = string.Empty;

    public int Quantity { get; set; }

    /// <summary>
    /// Unit price at the time of checkout (snapshot).
    /// This is the current Product.Price at checkout time, stored immutably.
    /// </summary>
    public decimal UnitPrice { get; set; }

    // Navigation properties
    public Order Order { get; set; } = null!;

    public Product Product { get; set; } = null!;
}