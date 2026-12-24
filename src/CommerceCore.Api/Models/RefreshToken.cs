namespace CommerceCore.Api.Models;

/// <summary>
/// A refresh token issued to a customer. Only the hash is stored; the raw token
/// exists only in the HttpOnly cookie and in memory during rotation.
/// </summary>
public class RefreshToken
{
    public int Id { get; set; }

    public int CustomerId { get; set; }

    /// <summary>
    /// SHA-256 hash of the raw token, hex encoded (64 characters).
    /// </summary>
    public string TokenHash { get; set; } = string.Empty;

    /// <summary>
    /// Groups all tokens in a rotation chain. A reused rotated token revokes
    /// every active token with the same FamilyId.
    /// </summary>
    public Guid FamilyId { get; set; }

    public DateTime CreatedAtUtc { get; set; }

    public DateTime ExpiresAtUtc { get; set; }

    /// <summary>
    /// Null means the token is active. When revoked, this is set to the
    /// revocation timestamp and RevocationReason is populated.
    /// </summary>
    public DateTime? RevokedAtUtc { get; set; }

    /// <summary>
    /// When this token was rotated, this holds the hash of the replacement token.
    /// </summary>
    public string? ReplacedByTokenHash { get; set; }

    /// <summary>
    /// Why this token was revoked. One of the RefreshTokenRevocationReason values.
    /// </summary>
    public string? RevocationReason { get; set; }

    /// <summary>
    /// Optional IP address that created this token. Helps incident review.
    /// </summary>
    public string? CreatedByIp { get; set; }

    // Navigation
    public Customer Customer { get; set; } = null!;
}