using System.ComponentModel.DataAnnotations;

namespace CommerceCore.Api.Dtos.Auth;

/// <summary>
/// Input for a customer changing their own password.
/// The current password proves the caller owns the account.
/// </summary>
public class ChangePasswordRequest
{
    [Required]
    [StringLength(128)]
    public string CurrentPassword { get; set; } = string.Empty;

    [Required]
    [StringLength(128, MinimumLength = 12)]
    public string NewPassword { get; set; } = string.Empty;
}
