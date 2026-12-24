namespace CommerceCore.Api.Security;

/// <summary>
/// Settings for refresh tokens, bound from the "RefreshTokens" configuration section.
/// </summary>
public class RefreshTokenOptions
{
    /// <summary>Configuration section name.</summary>
    public const string SectionName = "RefreshTokens";

    /// <summary>Lifetime of a refresh token in days.</summary>
    public int LifetimeDays { get; set; } = 14;

    /// <summary>Cookie name for the refresh token.</summary>
    public string CookieName { get; set; } = "cc_refresh";

    /// <summary>Cookie path. Narrow to /api/v1/auth so it isn't sent everywhere.</summary>
    public string CookiePath { get; set; } = "/api/v1/auth";

    /// <summary>SameSite mode. "Strict" is recommended with the Vite proxy.</summary>
    public string SameSite { get; set; } = "Strict";

    /// <summary>Whether the cookie requires Secure (HTTPS). Tests override to false.</summary>
    public bool Secure { get; set; } = true;
}