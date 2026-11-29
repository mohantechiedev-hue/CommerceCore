using System.ComponentModel.DataAnnotations;

namespace CommerceCore.Api.Dtos.Categories;

/// <summary>
/// Input for updating a category. Only the mutable fields are exposed;
/// the id comes from the route and IsActive is controlled by the service.
/// </summary>
public class UpdateCategoryRequest
{
    [Required]
    [StringLength(100)]
    [RegularExpression(@".*\S.*", ErrorMessage = "Name must contain at least one non-whitespace character.")]
    public string Name { get; set; } = string.Empty;

    [StringLength(500)]
    public string? Description { get; set; }
}
