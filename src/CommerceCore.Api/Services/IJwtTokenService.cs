using CommerceCore.Api.Models;

namespace CommerceCore.Api.Services;

/// <summary>
/// The access token plus the number of seconds it stays valid.
/// </summary>
public sealed record JwtTokenResult(string AccessToken, int ExpiresInSeconds);

/// <summary>
/// Creates signed JWT access tokens for authenticated customers.
/// </summary>
public interface IJwtTokenService
{
    JwtTokenResult CreateAccessToken(Customer customer);
}
