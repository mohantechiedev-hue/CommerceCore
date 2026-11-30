namespace CommerceCore.Api.Security;

/// <summary>
/// Strongly typed JWT settings, bound from the "Jwt" configuration section.
/// <para>
/// The signing <see cref="Key"/> is a secret. Locally it lives in .NET User
/// Secrets; in deployment it comes from an environment variable such as
/// <c>Jwt__Key</c>. It is never written to appsettings.json and never logged.
/// </para>
/// </summary>
public class JwtOptions
{
    /// <summary>Configuration section name.</summary>
    public const string SectionName = "Jwt";

    /// <summary>HMAC signing key. Must be at least 32 bytes for HS256.</summary>
    public string Key { get; set; } = string.Empty;

    /// <summary>Who issued the token. Validated on every request.</summary>
    public string Issuer { get; set; } = "CommerceCore";

    /// <summary>Who the token is intended for. Validated on every request.</summary>
    public string Audience { get; set; } = "CommerceCoreClients";

    /// <summary>Access-token lifetime in minutes.</summary>
    public int AccessTokenMinutes { get; set; } = 15;
}
