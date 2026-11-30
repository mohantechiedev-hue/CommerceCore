namespace CommerceCore.Api.Exceptions;

/// <summary>
/// Thrown when an order is not found or not accessible by the current user.
/// </summary>
public class OrderNotFoundException : Exception
{
    public int OrderId { get; }

    public OrderNotFoundException(int orderId)
        : base($"Order {orderId} not found.")
    {
        OrderId = orderId;
    }
}