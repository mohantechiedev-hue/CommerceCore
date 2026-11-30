using CommerceCore.Api.Dtos.Auth;

namespace CommerceCore.Api.Services;

/// <summary>
/// Outcome of a "change my own password" attempt.
/// </summary>
public enum ChangePasswordResult
{
    Success,
    NotFound,
    IncorrectCurrentPassword,
    PasswordNotSet
}

/// <summary>
/// Registration, login, and password management.
/// </summary>
public interface IAuthService
{
    /// <summary>
    /// Registers a new customer and returns an access token. The role is
    /// always Customer; the request cannot influence it.
    /// </summary>
    Task<AuthResponse> RegisterAsync(RegisterRequest request, CancellationToken cancellationToken = default);

    /// <summary>
    /// Verifies email and password. Returns null for every failure reason so
    /// callers cannot tell whether the email exists.
    /// </summary>
    Task<AuthResponse?> LoginAsync(LoginRequest request, CancellationToken cancellationToken = default);

    /// <summary>Changes the password of the authenticated customer.</summary>
    Task<ChangePasswordResult> ChangePasswordAsync(
        int customerId,
        ChangePasswordRequest request,
        CancellationToken cancellationToken = default);

    /// <summary>
    /// Sets a password for any active customer. Intended for administrators
    /// assisting a pre-auth customer or performing a supported reset.
    /// </summary>
    Task<bool> SetPasswordAsync(
        int customerId,
        SetPasswordRequest request,
        CancellationToken cancellationToken = default);
}
