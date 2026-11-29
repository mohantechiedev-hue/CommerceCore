using System.ComponentModel.DataAnnotations;

namespace CommerceCore.Api.Dtos.Categories;

/// <summary>
/// Input for creating a category. Validation attributes are enforced
/// automatically by [ApiController], which returns 400 for invalid input.
/// </summary>
public class CreateCategoryRequest
{
    [Required]
    [StringLength(100)]
    [RegularExpression(@".*\S.*", ErrorMessage = "Name must contain at least one non-whitespace character.")]
    public string Name { get; set; } = string.Empty;

    [StringLength(500)]
    public string? Description { get; set; }
}
