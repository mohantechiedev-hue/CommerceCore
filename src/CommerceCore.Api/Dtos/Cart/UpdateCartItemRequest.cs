using System.ComponentModel.DataAnnotations;

namespace CommerceCore.Api.Dtos.Cart;

/// <summary>
/// Request to update the quantity of a cart item.
/// </summary>
public class UpdateCartItemRequest
{
    /// <summary>
    /// The new quantity. Must be at least 1.
    /// Use DELETE /api/v1/cart/me/items/{itemId} to remove an item entirely.
    /// </summary>
    [Required]
    [Range(1, int.MaxValue, ErrorMessage = "Quantity must be at least 1.")]
    public int Quantity { get; set; }
}