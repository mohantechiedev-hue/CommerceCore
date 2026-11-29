using System.ComponentModel.DataAnnotations;

namespace CommerceCore.Api.Dtos.Customers;

/// <summary>
/// Input for updating a customer. All fields are optional (partial update).
/// </summary>
public class UpdateCustomerRequest
{
    [EmailAddress]
    [StringLength(256)]
    public string? Email { get; set; }

    [StringLength(100)]
    [RegularExpression(@".*\S.*", ErrorMessage = "First name must contain at least one non-whitespace character.")]
    public string? FirstName { get; set; }

    [StringLength(100)]
    [RegularExpression(@".*\S.*", ErrorMessage = "Last name must contain at least one non-whitespace character.")]
    public string? LastName { get; set; }

    [StringLength(20)]
    public string? Phone { get; set; }
}