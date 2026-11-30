namespace CommerceCore.Api.Models;

/// <summary>
/// Represents the possible states of an order.
/// Stored as a string in the database for readability.
/// </summary>
public static class OrderStatus
{
    /// <summary>Order has been placed, awaiting confirmation.</summary>
    public const string Pending = "Pending";

    /// <summary>Order has been confirmed by staff.</summary>
    public const string Confirmed = "Confirmed";

    /// <summary>Order has been shipped to the customer.</summary>
    public const string Shipped = "Shipped";

    /// <summary>Order has been delivered (terminal state).</summary>
    public const string Delivered = "Delivered";

    /// <summary>Order was cancelled before shipping (terminal state).</summary>
    public const string Cancelled = "Cancelled";

    /// <summary>
    /// Returns all valid status values.
    /// Useful for validation.
    /// </summary>
    public static readonly IReadOnlyList<string> All = new[]
    {
        Pending, Confirmed, Shipped, Delivered, Cancelled
    };

    /// <summary>
    /// Returns true if the status is a terminal state (no further transitions allowed).
    /// </summary>
    public static bool IsTerminal(string status) =>
        status == Delivered || status == Cancelled;

    /// <summary>
    /// Returns true if the status allows cancellation (Pending or Confirmed).
    /// </summary>
    public static bool IsCancellable(string status) =>
        status == Pending || status == Confirmed;

    /// <summary>
    /// Returns true if stock should be restored when transitioning to Cancelled from this status.
    /// </summary>
    public static bool RestoresStockOnCancellation(string currentStatus) =>
        currentStatus == Pending || currentStatus == Confirmed;
}