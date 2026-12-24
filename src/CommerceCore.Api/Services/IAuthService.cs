using CommerceCore.Api.Dtos.Auth;
using CommerceCore.Api.Models;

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

    /// <summary>
    /// Loads the active account for an email after authentication so a refresh
    /// token can be issued for it.
    /// </summary>
    Task<Customer?> GetActiveCustomerByEmailAsync(
        string email,
        CancellationToken cancellationToken = default);

    /// <summary>Changes the password of the authenticated customer.</summary>
    Task<ChangePasswordResult> ChangePasswordAsync(
        int customerId,
        ChangePasswordRequest request,
        CancellationToken cancellationToken = default);

    /// <summary>
    /// Sets a password for an active account of the expected role. Intended for
    /// administrators assisting a pre-auth customer or resetting a staff
    /// account through the dedicated staff endpoint.
    /// </summary>
    Task<bool> SetPasswordAsync(
        int customerId,
        SetPasswordRequest request,
        string requiredRole,
        CancellationToken cancellationToken = default);
}
