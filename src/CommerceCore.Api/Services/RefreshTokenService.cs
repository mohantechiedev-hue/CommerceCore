using System.Security.Cryptography;
using CommerceCore.Api.Data;
using CommerceCore.Api.Models;
using CommerceCore.Api.Security;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Microsoft.Extensions.Logging;

namespace CommerceCore.Api.Services;

/// <summary>
/// Implements refresh token storage, rotation, and revocation.
/// Only hashed tokens are persisted. Raw tokens exist only in the cookie and
/// briefly in memory during rotation.
/// </summary>
public class RefreshTokenService : IRefreshTokenService
{
    private readonly AppDbContext _db;
    private readonly RefreshTokenOptions _options;
    private readonly ILogger<RefreshTokenService> _logger;

    public RefreshTokenService(
        AppDbContext db,
        IOptions<RefreshTokenOptions> options,
        ILogger<RefreshTokenService> logger)
    {
        _db = db;
        _options = options.Value;
        _logger = logger;
    }

    public async Task<RefreshTokenIssueResult> IssueAsync(
        Customer customer,
        string? ipAddress,
        CancellationToken cancellationToken = default)
    {
        var rawToken = GenerateRawToken();
        var tokenHash = HashToken(rawToken);
        var familyId = Guid.NewGuid();
        var now = DateTime.UtcNow;

        var token = new RefreshToken
        {
            CustomerId = customer.Id,
            TokenHash = tokenHash,
            FamilyId = familyId,
            CreatedAtUtc = now,
            ExpiresAtUtc = now.AddDays(_options.LifetimeDays),
            CreatedByIp = TruncateIp(ipAddress)
        };

        _db.RefreshTokens.Add(token);

        try
        {
            await _db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException exception) when (UniqueConstraintErrorHelper.IsUniqueConstraintViolation(exception, "UX_RefreshTokens_TokenHash"))
        {
            // Extremely unlikely collision on the unique hash index
            _logger.LogWarning("Refresh token hash collision on issue (CustomerId={CustomerId})", customer.Id);
            return new RefreshTokenIssueResult(false, ErrorMessage: "Could not issue token. Please try again.");
        }

        _logger.LogInformation("Refresh token issued (Id={TokenId}, FamilyId={FamilyId})", token.Id, familyId);
        return new RefreshTokenIssueResult(true, RawToken: rawToken);
    }

    public async Task<RefreshTokenRotationResult> RotateAsync(
        string rawToken,
        string? ipAddress,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(rawToken))
        {
            return new RefreshTokenRotationResult(
                false, RefreshTokenRotationOutcome.Invalid,
                ErrorMessage: "Refresh token is missing.");
        }

        var tokenHash = HashToken(rawToken);

        // Step 1: find the token by hash
        var token = await _db.RefreshTokens
            .AsNoTracking()
            .FirstOrDefaultAsync(rt => rt.TokenHash == tokenHash, cancellationToken);

        if (token is null)
        {
            _logger.LogWarning("Refresh rotation: token not found");
            return new RefreshTokenRotationResult(
                false, RefreshTokenRotationOutcome.Invalid,
                ErrorMessage: "Invalid refresh token.");
        }

        // Step 2: if already revoked, branch on reason
        if (token.RevokedAtUtc is not null)
        {
            return await HandleRevokedToken(token, cancellationToken);
        }

        // Step 3: check expiry
        if (token.ExpiresAtUtc <= DateTime.UtcNow)
        {
            await MarkRevokedAsync(token.Id, RefreshTokenRevocationReason.Expired, cancellationToken);
            _logger.LogInformation("Refresh rotation: token expired (Id={TokenId})", token.Id);
            return new RefreshTokenRotationResult(
                false, RefreshTokenRotationOutcome.Expired,
                ErrorMessage: "Refresh token has expired.");
        }

        // Step 4: load the customer and check active status
        var customer = await _db.Customers
            .FirstOrDefaultAsync(c => c.Id == token.CustomerId && c.IsActive, cancellationToken);

        if (customer is null)
        {
            await MarkRevokedAsync(token.Id, RefreshTokenRevocationReason.InactiveCustomer, cancellationToken);
            _logger.LogWarning("Refresh rotation: customer inactive or missing (Id={TokenId})", token.Id);
            return new RefreshTokenRotationResult(
                false, RefreshTokenRotationOutcome.InactiveCustomer,
                ErrorMessage: "Account is inactive.");
        }

        // Step 5: atomic rotation
        return await PerformRotationAsync(token, customer, ipAddress, cancellationToken);
    }

    public async Task RevokeAsync(
        string rawToken,
        string reason,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(rawToken))
        {
            return;
        }

        var tokenHash = HashToken(rawToken);
        var token = await _db.RefreshTokens
            .FirstOrDefaultAsync(rt => rt.TokenHash == tokenHash, cancellationToken);

        if (token is not null && token.RevokedAtUtc is null)
        {
            await MarkRevokedAsync(token.Id, reason, cancellationToken);
            _logger.LogInformation("Refresh token revoked (Id={TokenId}, Reason={Reason})", token.Id, reason);
        }
    }

    public async Task RevokeFamilyAsync(
        Guid familyId,
        string reason,
        CancellationToken cancellationToken = default)
    {
        var now = DateTime.UtcNow;
        var affected = await _db.RefreshTokens
            .Where(rt => rt.FamilyId == familyId && rt.RevokedAtUtc == null)
            .ExecuteUpdateAsync(setters => setters
                .SetProperty(rt => rt.RevokedAtUtc, now)
                .SetProperty(rt => rt.RevocationReason, reason),
            cancellationToken);

        if (affected > 0)
        {
            _logger.LogWarning("Refresh token family revoked (FamilyId={FamilyId}, Reason={Reason}, Count={Count})",
                familyId, reason, affected);
        }
    }

    // ========== Private helpers ==========

    private async Task<RefreshTokenRotationResult> HandleRevokedToken(
        RefreshToken token,
        CancellationToken cancellationToken)
    {
        var reason = token.RevocationReason ?? string.Empty;

        switch (reason)
        {
            case RefreshTokenRevocationReason.Rotated:
                // A rotated token was presented again -> revoke the whole family
                await RevokeFamilyAsync(token.FamilyId, RefreshTokenRevocationReason.ReuseDetected, cancellationToken);
                _logger.LogWarning("Reuse detected: family revoked (FamilyId={FamilyId})", token.FamilyId);
                return new RefreshTokenRotationResult(
                    false, RefreshTokenRotationOutcome.ReuseDetected,
                    ErrorMessage: "Token reuse detected. Please log in again.");

            case RefreshTokenRevocationReason.Logout:
                // Logout-revoked token presented again -> just reject, don't touch family
                _logger.LogInformation("Refresh attempted with logout-revoked token (Id={TokenId})", token.Id);
                return new RefreshTokenRotationResult(
                    false, RefreshTokenRotationOutcome.RevokedByLogout,
                    ErrorMessage: "Session ended. Please log in again.");

            case RefreshTokenRevocationReason.ReuseDetected:
                // Family already revoked due to reuse
                _logger.LogInformation("Refresh attempted with already-reused token (Id={TokenId})", token.Id);
                return new RefreshTokenRotationResult(
                    false, RefreshTokenRotationOutcome.ReuseDetected,
                    ErrorMessage: "Token reuse detected. Please log in again.");

            case RefreshTokenRevocationReason.InactiveCustomer:
                _logger.LogInformation("Refresh attempted with inactive-customer token (Id={TokenId})", token.Id);
                return new RefreshTokenRotationResult(
                    false, RefreshTokenRotationOutcome.InactiveCustomer,
                    ErrorMessage: "Account is inactive.");

            case RefreshTokenRevocationReason.Expired:
                _logger.LogInformation("Refresh attempted with expired token (Id={TokenId})", token.Id);
                return new RefreshTokenRotationResult(
                    false, RefreshTokenRotationOutcome.Expired,
                    ErrorMessage: "Refresh token has expired.");

            default:
                _logger.LogWarning("Refresh attempted with unknown revocation reason (Id={TokenId}, Reason={Reason})",
                    token.Id, reason);
                return new RefreshTokenRotationResult(
                    false, RefreshTokenRotationOutcome.Invalid,
                    ErrorMessage: "Invalid refresh token.");
        }
    }

    private async Task<RefreshTokenRotationResult> PerformRotationAsync(
        RefreshToken oldToken,
        Customer customer,
        string? ipAddress,
        CancellationToken cancellationToken)
    {
        var newRawToken = GenerateRawToken();
        var newTokenHash = HashToken(newRawToken);
        var now = DateTime.UtcNow;

        // Atomic conditional update: only succeeds if the row is still active
        var affected = await _db.RefreshTokens
            .Where(rt => rt.Id == oldToken.Id && rt.RevokedAtUtc == null)
            .ExecuteUpdateAsync(setters => setters
                .SetProperty(rt => rt.RevokedAtUtc, now)
                .SetProperty(rt => rt.ReplacedByTokenHash, newTokenHash)
                .SetProperty(rt => rt.RevocationReason, RefreshTokenRevocationReason.Rotated),
            cancellationToken);

        if (affected == 0)
        {
            // Lost the race. Re-read and apply the correct branch.
            var current = await _db.RefreshTokens
                .AsNoTracking()
                .FirstOrDefaultAsync(rt => rt.Id == oldToken.Id, cancellationToken);

            if (current is not null && current.RevokedAtUtc is not null)
            {
                return await HandleRevokedToken(current, cancellationToken);
            }

            // Should not happen, but be safe
            _logger.LogWarning("Rotation lost race but token state unclear (Id={TokenId})", oldToken.Id);
            return new RefreshTokenRotationResult(
                false, RefreshTokenRotationOutcome.Error,
                ErrorMessage: "Could not rotate token. Please try again.");
        }

        // Insert the replacement token in the same family
        var newToken = new RefreshToken
        {
            CustomerId = customer.Id,
            TokenHash = newTokenHash,
            FamilyId = oldToken.FamilyId,
            CreatedAtUtc = now,
            ExpiresAtUtc = now.AddDays(_options.LifetimeDays),
            CreatedByIp = TruncateIp(ipAddress)
        };

        _db.RefreshTokens.Add(newToken);

        try
        {
            await _db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException exception) when (UniqueConstraintErrorHelper.IsUniqueConstraintViolation(exception, "UX_RefreshTokens_TokenHash"))
        {
            _logger.LogWarning("Refresh token hash collision on rotation (CustomerId={CustomerId})", customer.Id);
            return new RefreshTokenRotationResult(
                false, RefreshTokenRotationOutcome.Error,
                ErrorMessage: "Could not rotate token. Please try again.");
        }

        _logger.LogInformation("Refresh token rotated (OldId={OldId}, NewId={NewId}, FamilyId={FamilyId})",
            oldToken.Id, newToken.Id, oldToken.FamilyId);

        return new RefreshTokenRotationResult(
            true, RefreshTokenRotationOutcome.Success,
            RawToken: newRawToken,
            Customer: customer);
    }

    private async Task MarkRevokedAsync(int tokenId, string reason, CancellationToken cancellationToken)
    {
        var now = DateTime.UtcNow;
        await _db.RefreshTokens
            .Where(rt => rt.Id == tokenId && rt.RevokedAtUtc == null)
            .ExecuteUpdateAsync(setters => setters
                .SetProperty(rt => rt.RevokedAtUtc, now)
                .SetProperty(rt => rt.RevocationReason, reason),
            cancellationToken);
    }

    private static string GenerateRawToken()
    {
        var bytes = new byte[32];
        RandomNumberGenerator.Fill(bytes);
        return Base64UrlEncode(bytes);
    }

    private static string HashToken(string rawToken)
    {
        using var sha = SHA256.Create();
        var hash = sha.ComputeHash(System.Text.Encoding.UTF8.GetBytes(rawToken));
        return Convert.ToHexString(hash).ToLowerInvariant();
    }

    private static string Base64UrlEncode(byte[] bytes)
    {
        return Convert.ToBase64String(bytes)
            .Replace('+', '-')
            .Replace('/', '_')
            .TrimEnd('=');
    }

    private static string? TruncateIp(string? ip)
    {
        if (string.IsNullOrWhiteSpace(ip))
        {
            return null;
        }
        return ip.Length > 45 ? ip[..45] : ip;
    }
}