using System.Security.Cryptography;
using System.Text;
using Microsoft.IdentityModel.Tokens;

namespace CommerceCore.Api.Security;

/// <summary>
/// Builds the HMAC signing key used for both issuing and validating JWT access
/// tokens. Keeping this in one place guarantees the "kid" header written by
/// <c>JwtTokenService</c> always matches the key registered for validation in
/// <c>Program.cs</c>.
/// </summary>
public static class JwtSigningKey
{
    public static byte[] DeriveKeyBytes(string key)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(key);

        // Per RFC 2104, HMAC keys longer than the hash block size (64 bytes for
        // SHA-256) are pre-hashed.
        var rawKeyBytes = Encoding.UTF8.GetBytes(key);
        return rawKeyBytes.Length > 64
            ? SHA256.HashData(rawKeyBytes)
            : rawKeyBytes;
    }

    public static string DeriveKeyId(byte[] keyBytes)
    {
        ArgumentNullException.ThrowIfNull(keyBytes);
        return Convert.ToHexString(SHA256.HashData(keyBytes))[..16];
    }

    public static SymmetricSecurityKey Create(string key)
    {
        var keyBytes = DeriveKeyBytes(key);
        return new SymmetricSecurityKey(keyBytes) { KeyId = DeriveKeyId(keyBytes) };
    }
}
