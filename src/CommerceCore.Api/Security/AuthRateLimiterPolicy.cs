using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Extensions.Options;

namespace CommerceCore.Api.Security;

/// <summary>
/// A per-IP fixed-window rate limiter for authentication endpoints.
/// <para>
/// The policy is a class (rather than an inline lambda) so it can read its
/// limits from dependency injection. Tests override those limits without
/// touching production settings.
/// </para>
/// <para>
/// Windows are counted in process memory, so limits are per API instance. A
/// multi-instance deployment needs a distributed limiter for global limits.
/// </para>
/// </summary>
public sealed class AuthRateLimiterPolicy : IRateLimiterPolicy<string>
{
    /// <summary>Name used by <c>[EnableRateLimiting]</c>.</summary>
    public const string PolicyName = "auth";

    private readonly AuthRateLimitOptions _options;

    public AuthRateLimiterPolicy(IOptions<AuthRateLimitOptions> options)
    {
        _options = options.Value;
    }

    // Returning null means the middleware uses the global RejectionStatusCode
    // configured in Program.cs (429 Too Many Requests).
    public Func<OnRejectedContext, CancellationToken, ValueTask>? OnRejected => null;

    public RateLimitPartition<string> GetPartition(HttpContext httpContext)
    {
        // The partition key groups requests from the same caller. Behind a
        // trusted reverse proxy (or configured edge client-IP header) the
        // forwarded-headers / client-IP middleware has already replaced
        // RemoteIpAddress with the real client address.
        var clientKey = httpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown";

        return RateLimitPartition.GetFixedWindowLimiter(clientKey, _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = _options.AuthPermitLimit,
            Window = TimeSpan.FromSeconds(_options.AuthWindowSeconds),
            QueueLimit = 0,
            AutoReplenishment = true
        });
    }
}
