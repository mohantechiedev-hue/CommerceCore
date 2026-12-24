namespace CommerceCore.Api.Security;

/// <summary>
/// Settings for the general API-wide rate limiter, bound from the
/// "RateLimiting" configuration section.
/// <para>
/// The auth endpoints keep their stricter <see cref="AuthRateLimitOptions"/>
/// policy. This limiter is the broad safety net for every other endpoint.
/// </para>
/// </summary>
public class GeneralRateLimitOptions
{
    /// <summary>Configuration section name (shared with the auth limiter).</summary>
    public const string SectionName = "RateLimiting";

    /// <summary>How many API requests one IP may make in the window.</summary>
    public int GeneralPermitLimit { get; set; } = 100;

    /// <summary>Length of the fixed window in seconds.</summary>
    public int GeneralWindowSeconds { get; set; } = 60;
}
