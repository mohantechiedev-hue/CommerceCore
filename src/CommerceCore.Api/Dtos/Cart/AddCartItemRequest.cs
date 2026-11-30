using System.ComponentModel.DataAnnotations;

namespace CommerceCore.Api.Dtos.Cart;

/// <summary>
/// Request to add a product to the cart.
/// </summary>
public class AddCartItemRequest
{
    /// <summary>
    /// The product to add. Must exist and be active.
    /// </summary>
    [Required]
    public int ProductId { get; set; }

    /// <summary>
    /// Quantity to add. Must be at least 1.
    /// </summary>
    [Required]
    [Range(1, int.MaxValue, ErrorMessage = "Quantity must be at least 1.")]
    public int Quantity { get; set; }
}