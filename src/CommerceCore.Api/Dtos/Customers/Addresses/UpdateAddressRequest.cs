using System.ComponentModel.DataAnnotations;

namespace CommerceCore.Api.Dtos.Customers.Addresses;

/// <summary>
/// Input for updating a customer address. All fields are optional (partial update).
/// </summary>
public class UpdateAddressRequest
{
    [StringLength(50)]
    [RegularExpression(@".*\S.*", ErrorMessage = "Label must contain at least one non-whitespace character.")]
    public string? Label { get; set; }

    [StringLength(200)]
    [RegularExpression(@".*\S.*", ErrorMessage = "Street must contain at least one non-whitespace character.")]
    public string? Street { get; set; }

    [StringLength(100)]
    [RegularExpression(@".*\S.*", ErrorMessage = "City must contain at least one non-whitespace character.")]
    public string? City { get; set; }

    [StringLength(100)]
    [RegularExpression(@".*\S.*", ErrorMessage = "State must contain at least one non-whitespace character.")]
    public string? State { get; set; }

    [StringLength(20)]
    [RegularExpression(@".*\S.*", ErrorMessage = "Postal code must contain at least one non-whitespace character.")]
    public string? PostalCode { get; set; }

    [StringLength(100)]
    public string? Country { get; set; }

    public bool? IsDefault { get; set; }
}