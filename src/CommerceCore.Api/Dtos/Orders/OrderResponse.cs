namespace CommerceCore.Api.Dtos.Orders;

/// <summary>
/// Response DTO for an order.
/// </summary>
public sealed record OrderResponse
{
    public int Id { get; init; }

    public int CustomerId { get; init; }

    public string Status { get; init; } = string.Empty;

    public decimal Subtotal { get; init; }

    public IReadOnlyList<OrderItemResponse> Items { get; init; } = [];

    /// <summary>
    /// Shipping address captured when the order was placed.
    /// Null for orders placed before address snapshots were introduced.
    /// </summary>
    public OrderAddressResponse? ShippingAddress { get; init; }

    public DateTime CreatedAtUtc { get; init; }

    public DateTime UpdatedAtUtc { get; init; }
}