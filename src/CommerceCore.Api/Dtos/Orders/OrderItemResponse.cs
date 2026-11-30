namespace CommerceCore.Api.Dtos.Orders;

/// <summary>
/// Response DTO for an order item.
/// Contains snapshots of product data at checkout time.
/// </summary>
public sealed record OrderItemResponse
{
    public int Id { get; init; }

    public int ProductId { get; init; }

    /// <summary>
    /// Product name at the time of checkout (snapshot).
    /// </summary>
    public string ProductName { get; init; } = string.Empty;

    /// <summary>
    /// Product SKU at the time of checkout (snapshot).
    /// </summary>
    public string ProductSku { get; init; } = string.Empty;

    public int Quantity { get; init; }

    /// <summary>
    /// Unit price at the time of checkout (snapshot).
    /// </summary>
    public decimal UnitPrice { get; init; }

    /// <summary>
    /// Line total = Quantity * UnitPrice.
    /// </summary>
    public decimal LineTotal => Quantity * UnitPrice;
}