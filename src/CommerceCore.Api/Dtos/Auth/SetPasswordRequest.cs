using System.ComponentModel.DataAnnotations;

namespace CommerceCore.Api.Dtos.Auth;

/// <summary>
/// Input for an administrator setting a password on behalf of a customer.
/// Used for pre-auth customers and for assisted password resets.
/// </summary>
public class SetPasswordRequest
{
    [Required]
    [StringLength(128, MinimumLength = 12)]
    public string NewPassword { get; set; } = string.Empty;
}
