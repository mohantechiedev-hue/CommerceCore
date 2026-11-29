using System.ComponentModel.DataAnnotations;

namespace CommerceCore.Api.Dtos.Customers;

/// <summary>
/// Input for creating a customer. Validation attributes are enforced
/// automatically by [ApiController], which returns 400 for invalid input.
/// </summary>
public class CreateCustomerRequest
{
    [Required]
    [EmailAddress]
    [StringLength(256)]
    public string Email { get; set; } = string.Empty;

    [Required]
    [StringLength(100)]
    [RegularExpression(@".*\S.*", ErrorMessage = "First name must contain at least one non-whitespace character.")]
    public string FirstName { get; set; } = string.Empty;

    [Required]
    [StringLength(100)]
    [RegularExpression(@".*\S.*", ErrorMessage = "Last name must contain at least one non-whitespace character.")]
    public string LastName { get; set; } = string.Empty;

    [StringLength(20)]
    public string? Phone { get; set; }
}