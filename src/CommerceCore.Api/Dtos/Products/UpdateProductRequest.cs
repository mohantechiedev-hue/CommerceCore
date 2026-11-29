using System.ComponentModel.DataAnnotations;

namespace CommerceCore.Api.Dtos.Products;

/// <summary>
/// Input for updating a product. Only the mutable fields are exposed;
/// the id comes from the route and IsActive is controlled by the service.
/// </summary>
public class UpdateProductRequest
{
    [StringLength(200)]
    [RegularExpression(@".*\S.*", ErrorMessage = "Name must contain at least one non-whitespace character.")]
    public string? Name { get; set; }

    [StringLength(2000)]
    public string? Description { get; set; }

    [StringLength(50)]
    [RegularExpression(@".*\S.*", ErrorMessage = "SKU must contain at least one non-whitespace character.")]
    public string? Sku { get; set; }

    [Range(0.01, double.MaxValue, ErrorMessage = "Price must be greater than zero.")]
    public decimal? Price { get; set; }

    [Range(0, int.MaxValue, ErrorMessage = "Stock quantity must be zero or greater.")]
    public int? StockQuantity { get; set; }

    [Range(1, int.MaxValue, ErrorMessage = "CategoryId must be a positive integer.")]
    public int? CategoryId { get; set; }
}