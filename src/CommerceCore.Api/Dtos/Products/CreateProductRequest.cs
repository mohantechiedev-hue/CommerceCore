using System.ComponentModel.DataAnnotations;

namespace CommerceCore.Api.Dtos.Products;

/// <summary>
/// Input for creating a product. Validation attributes are enforced
/// automatically by [ApiController], which returns 400 for invalid input.
/// </summary>
public class CreateProductRequest
{
    [Required]
    [StringLength(200)]
    [RegularExpression(@".*\S.*", ErrorMessage = "Name must contain at least one non-whitespace character.")]
    public string Name { get; set; } = string.Empty;

    [StringLength(2000)]
    public string? Description { get; set; }

    [Required]
    [StringLength(50)]
    [RegularExpression(@".*\S.*", ErrorMessage = "SKU must contain at least one non-whitespace character.")]
    public string Sku { get; set; } = string.Empty;

    [Required]
    [Range(0.01, double.MaxValue, ErrorMessage = "Price must be greater than zero.")]
    public decimal Price { get; set; }

    [Required]
    [Range(0, int.MaxValue, ErrorMessage = "Stock quantity must be zero or greater.")]
    public int StockQuantity { get; set; }

    [Required]
    [Range(1, int.MaxValue, ErrorMessage = "CategoryId must be a positive integer.")]
    public int CategoryId { get; set; }
}