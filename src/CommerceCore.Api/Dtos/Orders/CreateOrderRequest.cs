namespace CommerceCore.Api.Dtos.Orders;

/// <summary>
/// Request to create an order from the current user's cart.
/// <para>
/// The order items and totals are derived entirely from the authenticated
/// customer's cart. The only optional input is the saved address to ship to.
/// </para>
/// </summary>
public sealed record CreateOrderRequest
{
    /// <summary>
    /// Optional saved address to ship to. When omitted, the customer's default
    /// address is used, or their only address. Checkout fails with a clear 400
    /// error when no usable address exists.
    /// </summary>
    public int? ShippingAddressId { get; init; }
}
