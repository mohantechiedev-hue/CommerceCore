using System.ComponentModel.DataAnnotations;

namespace CommerceCore.Api.Dtos.Auth;

/// <summary>
/// Input for public customer registration.
/// <para>
/// There is deliberately no Role field: registration always creates a
/// Customer. A client cannot ask to become an Admin.
/// </para>
/// </summary>
public class RegisterRequest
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

    /// <summary>
    /// Minimum 12 characters. No upper/lower/digit/special composition rules:
    /// length is the property that matters most in modern password guidance.
    /// </summary>
    [Required]
    [StringLength(128, MinimumLength = 12)]
    public string Password { get; set; } = string.Empty;
}
