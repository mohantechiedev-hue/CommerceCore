using System.Globalization;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using CommerceCore.Api.Models;
using CommerceCore.Api.Security;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;

namespace CommerceCore.Api.Services;

/// <summary>
/// Builds short-lived JWT access tokens signed with the configured HMAC key.
/// <para>
/// The token carries only what the API needs to identify the caller:
/// the customer id (<c>sub</c>), email, display name, and role. It never
/// contains a password hash or any other secret.
/// </para>
/// </summary>
public class JwtTokenService : IJwtTokenService
{
    private readonly JwtOptions _options;

    public JwtTokenService(IOptions<JwtOptions> options)
    {
        _options = options.Value;
    }

    public JwtTokenResult CreateAccessToken(Customer customer)
    {
        var now = DateTime.UtcNow;
        var expiresAtUtc = now.AddMinutes(_options.AccessTokenMinutes);

        var claims = new List<Claim>
        {
            // "sub" is the standard subject claim. The API reads the customer
            // id from here, never from the request body or URL.
            new(JwtRegisteredClaimNames.Sub, customer.Id.ToString(CultureInfo.InvariantCulture)),
            new(JwtRegisteredClaimNames.Email, customer.Email),
            new(JwtRegisteredClaimNames.Name, BuildDisplayName(customer)),
            new(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString("N")),

            // The claim type "role" matches RoleClaimType configured in Program.cs.
            new("role", customer.Role)
        };

        // The shared helper also derives the stable "kid" header, matching the
        // validation key registered in Program.cs.
        var signingKey = JwtSigningKey.Create(_options.Key);
        var credentials = new SigningCredentials(signingKey, SecurityAlgorithms.HmacSha256);

        var token = new JwtSecurityToken(
            issuer: _options.Issuer,
            audience: _options.Audience,
            claims: claims,
            notBefore: now,
            expires: expiresAtUtc,
            signingCredentials: credentials);

        var value = new JwtSecurityTokenHandler().WriteToken(token);

        return new JwtTokenResult(value, _options.AccessTokenMinutes * 60);
    }

    private static string BuildDisplayName(Customer customer)
    {
        return $"{customer.FirstName} {customer.LastName}".Trim();
    }
}
