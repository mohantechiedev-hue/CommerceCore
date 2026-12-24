using CommerceCore.Api.Models;

namespace CommerceCore.Api.Services;

/// <summary>
/// Refresh token lifecycle operations.
/// </summary>
public interface IRefreshTokenService
{
    /// <summary>
    /// Issues a new refresh token for the given customer.
    /// </summary>
    Task<RefreshTokenIssueResult> IssueAsync(
        Customer customer,
        string? ipAddress,
        CancellationToken cancellationToken = default);

    /// <summary>
    /// Rotates a refresh token: validates the presented token, revokes it, and issues a replacement.
    /// Returns the new raw token on success, or a failure reason.
    /// </summary>
    Task<RefreshTokenRotationResult> RotateAsync(
        string rawToken,
        string? ipAddress,
        CancellationToken cancellationToken = default);

    /// <summary>
    /// Revokes a specific refresh token by its raw value.
    /// </summary>
    Task RevokeAsync(
        string rawToken,
        string reason,
        CancellationToken cancellationToken = default);

    /// <summary>
    /// Revokes every active token in a family. Used when reuse is detected.
    /// </summary>
    Task RevokeFamilyAsync(
        Guid familyId,
        string reason,
        CancellationToken cancellationToken = default);
}

/// <summary>
/// Result of issuing a new refresh token.
/// </summary>
public sealed record RefreshTokenIssueResult(
    bool Success,
    string? RawToken = null,
    string? ErrorMessage = null);

/// <summary>
/// Result of rotating a refresh token.
/// </summary>
public sealed record RefreshTokenRotationResult(
    bool Success,
    RefreshTokenRotationOutcome Outcome,
    string? RawToken = null,
    Customer? Customer = null,
    string? ErrorMessage = null);

/// <summary>
/// Why a rotation failed.
/// </summary>
public enum RefreshTokenRotationOutcome
{
    Success,
    Invalid,
    Expired,
    RevokedByLogout,
    RevokedByRotation,
    ReuseDetected,
    InactiveCustomer,
    Error
}