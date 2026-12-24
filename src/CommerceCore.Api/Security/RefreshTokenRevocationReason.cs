namespace CommerceCore.Api.Security;

/// <summary>
/// Standardized reasons for refresh-token revocation.
/// Using a single class avoids typos and makes branch logic explicit.
/// </summary>
public static class RefreshTokenRevocationReason
{
    /// <summary>The token was exchanged for a replacement during a valid refresh.</summary>
    public const string Rotated = "Rotated";

    /// <summary>The user explicitly logged out this session.</summary>
    public const string Logout = "Logout";

    /// <summary>A rotated token was presented again. The entire family is revoked.</summary>
    public const string ReuseDetected = "ReuseDetected";

    /// <summary>The customer account was inactive when refresh was attempted.</summary>
    public const string InactiveCustomer = "InactiveCustomer";

    /// <summary>The token was past its expiry when refresh was attempted.</summary>
    public const string Expired = "Expired";
}