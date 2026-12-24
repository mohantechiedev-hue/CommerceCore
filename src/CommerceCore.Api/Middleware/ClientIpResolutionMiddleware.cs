using System.Net;
using CommerceCore.Api.Security;
using Microsoft.Extensions.Options;

namespace CommerceCore.Api.Middleware;

/// <summary>
/// Replaces the connection's remote IP with the value of a configured trusted
/// edge header (for example Cloudflare's <c>CF-Connecting-IP</c> on Render).
/// <para>
/// This middleware is an opt-in alternative for platforms whose proxy
/// addresses are not fixed or published. It does nothing unless
/// <c>ClientIp:TrustedHeader</c> is configured, and it accepts only a single
/// valid IP address from that header. Multiple header values, comma-separated
/// lists (such as a forged <c>X-Forwarded-For</c> chain) and malformed values
/// are ignored, so a caller can never inject a fake client identity through
/// this path.
/// </para>
/// </summary>
public sealed class ClientIpResolutionMiddleware
{
    private readonly RequestDelegate _next;
    private readonly string? _trustedHeader;

    public ClientIpResolutionMiddleware(
        RequestDelegate next,
        IOptions<ClientIpOptions> options)
    {
        _next = next;

        var header = options.Value.TrustedHeader?.Trim();
        if (string.IsNullOrEmpty(header))
        {
            _trustedHeader = null;
        }
        else
        {
            if (!ClientIpOptions.IsValidHeaderName(header))
            {
                throw new InvalidOperationException(
                    $"ClientIp:TrustedHeader '{header}' is not a valid HTTP header name.");
            }

            _trustedHeader = header;
        }
    }

    public Task InvokeAsync(HttpContext context)
    {
        if (_trustedHeader is null)
        {
            return _next(context);
        }

        if (context.Request.Headers.TryGetValue(_trustedHeader, out var values) &&
            values.Count == 1 &&
            IPAddress.TryParse(values[0]?.Trim(), out var clientIp))
        {
            context.Connection.RemoteIpAddress = clientIp;
        }

        return _next(context);
    }
}
