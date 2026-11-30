using System.ComponentModel.DataAnnotations;

namespace CommerceCore.Api.Dtos.Orders;

/// <summary>
/// Request to update an order's status (admin only).
/// </summary>
public sealed record UpdateOrderStatusRequest
{
    /// <summary>
    /// The new status to set. Must be a valid <see cref="Models.OrderStatus"/> value.
    /// </summary>
    [Required]
    public string Status { get; init; } = string.Empty;
}