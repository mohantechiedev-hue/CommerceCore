namespace CommerceCore.Api.Exceptions;

/// <summary>
/// Thrown when an admin attempts an invalid order status transition.
/// </summary>
public class InvalidOrderStatusTransitionException : Exception
{
    public string CurrentStatus { get; }
    public string RequestedStatus { get; }

    public InvalidOrderStatusTransitionException(string currentStatus, string requestedStatus)
        : base($"Cannot transition order from '{currentStatus}' to '{requestedStatus}'.")
    {
        CurrentStatus = currentStatus;
        RequestedStatus = requestedStatus;
    }
}