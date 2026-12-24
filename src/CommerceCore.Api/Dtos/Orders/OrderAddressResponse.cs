namespace CommerceCore.Api.Dtos.Orders;

/// <summary>
/// Snapshot of the shipping address stored on an order at checkout time.
/// Returns null on <see cref="OrderResponse.ShippingAddress"/> for orders
/// placed before address snapshots were introduced.
/// </summary>
public sealed record OrderAddressResponse
{
    public string Label { get; init; } = string.Empty;

    public string Street { get; init; } = string.Empty;

    public string City { get; init; } = string.Empty;

    public string State { get; init; } = string.Empty;

    public string PostalCode { get; init; } = string.Empty;

    public string Country { get; init; } = string.Empty;
}
