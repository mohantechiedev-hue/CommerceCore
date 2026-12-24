using System.Text.RegularExpressions;

namespace CommerceCore.Api.Middleware;

/// <summary>
/// Gives every request a correlation ID so log lines from one request can be
/// tied together.
/// <para>
/// An incoming <c>X-Correlation-ID</c> is reused only when it is safe. A value
/// with unexpected characters (which could inject extra HTTP headers or forge
/// log lines) or an unreasonable length is replaced with a freshly generated
/// ID. The final ID is returned in the response header and stored in
/// <see cref="HttpContext.Items"/> so later middleware can log it.
/// </para>
/// </summary>
public sealed class CorrelationIdMiddleware
{
    /// <summary>Request/response header carrying the correlation ID.</summary>
    public const string HeaderName = "X-Correlation-ID";

    /// <summary>Key used to store the correlation ID in <see cref="HttpContext.Items"/>.</summary>
    public const string ItemKey = "CorrelationId";

    /// <summary>Longest incoming value accepted. Longer values are replaced.</summary>
    public const int MaxLength = 64;

    // Letters, digits, dot, underscore and hyphen only. In particular this
    // rejects CR/LF (header injection) and commas (multiple header values).
    private static readonly Regex ValidIdPattern =
        new("^[A-Za-z0-9][A-Za-z0-9._-]*$", RegexOptions.Compiled | RegexOptions.CultureInvariant);

    private readonly RequestDelegate _next;
    private readonly ILogger<CorrelationIdMiddleware> _logger;

    public CorrelationIdMiddleware(RequestDelegate next, ILogger<CorrelationIdMiddleware> logger)
    {
        _next = next;
        _logger = logger;
    }

    public async Task InvokeAsync(HttpContext context)
    {
        var correlationId = ResolveCorrelationId(context);

        // TraceIdentifier is what the framework puts in its own log scopes, so
        // keeping it in sync makes framework logs line up with ours.
        context.TraceIdentifier = correlationId;
        context.Items[ItemKey] = correlationId;

        // Set the response header before calling the rest of the pipeline so
        // it is present even on redirects, 404s and error responses.
        context.Response.Headers[HeaderName] = correlationId;

        using (_logger.BeginScope(new Dictionary<string, object>
        {
            [ItemKey] = correlationId
        }))
        {
            await _next(context);
        }
    }

    private static string ResolveCorrelationId(HttpContext context)
    {
        if (context.Request.Headers.TryGetValue(HeaderName, out var values))
        {
            var incoming = values.ToString().Trim();

            if (incoming.Length is > 0 and <= MaxLength && ValidIdPattern.IsMatch(incoming))
            {
                return incoming;
            }
        }

        // "N" formatting gives a compact 32-character hex string with no
        // braces or hyphens, which is easy to copy from a log line.
        return Guid.NewGuid().ToString("N");
    }
}
