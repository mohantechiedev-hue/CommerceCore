namespace CommerceCore.Api.Security;

/// <summary>
/// Settings for the login/registration rate limiter, bound from the
/// "RateLimiting" configuration section.
/// <para>
/// This is deliberately simple: a fixed window per client IP address. It is
/// basic protection against password-guessing bursts, not a substitute for a
/// full account-lockout or bot-detection system.
/// </para>
/// </summary>
public class AuthRateLimitOptions
{
    /// <summary>Configuration section name.</summary>
    public const string SectionName = "RateLimiting";

    /// <summary>How many auth requests one IP may make in the window.</summary>
    public int AuthPermitLimit { get; set; } = 5;

    /// <summary>Length of the fixed window in seconds.</summary>
    public int AuthWindowSeconds { get; set; } = 60;
}
