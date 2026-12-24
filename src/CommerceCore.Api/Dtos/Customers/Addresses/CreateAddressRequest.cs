using System.ComponentModel.DataAnnotations;

namespace CommerceCore.Api.Dtos.Customers.Addresses;

/// <summary>
/// Input for creating a customer address.
/// </summary>
public class CreateAddressRequest
{
    [Required]
    [StringLength(50)]
    [RegularExpression(@".*\S.*", ErrorMessage = "Label must contain at least one non-whitespace character.")]
    public string Label { get; set; } = string.Empty;

    [Required]
    [StringLength(200)]
    [RegularExpression(@".*\S.*", ErrorMessage = "Street must contain at least one non-whitespace character.")]
    public string Street { get; set; } = string.Empty;

    [Required]
    [StringLength(100)]
    [RegularExpression(@".*\S.*", ErrorMessage = "City must contain at least one non-whitespace character.")]
    public string City { get; set; } = string.Empty;

    [Required]
    [StringLength(100)]
    [RegularExpression(@".*\S.*", ErrorMessage = "State must contain at least one non-whitespace character.")]
    public string State { get; set; } = string.Empty;

    [Required]
    [StringLength(20)]
    [RegularExpression(@".*\S.*", ErrorMessage = "Postal code must contain at least one non-whitespace character.")]
    public string PostalCode { get; set; } = string.Empty;

    [StringLength(100)]
    public string Country { get; set; } = "India";

    public bool IsDefault { get; set; } = false;
}