namespace CommerceCore.Api.Dtos.Orders;

/// <summary>
/// Request to create an order from the current user's cart.
/// No input fields needed - the order is derived entirely from the authenticated customer's cart.
/// </summary>
public sealed record CreateOrderRequest();