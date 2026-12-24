namespace CommerceCore.Api.Middleware;

/// <summary>
/// Adds defensive HTTP response headers to API responses.
/// <para>
/// These headers are deliberately conservative for a JSON API. Swagger UI is
/// excluded from the Content-Security-Policy because its interactive page uses
/// inline scripts and styles; the policy is also only added outside
/// Development so local tooling keeps working.
/// </para>
/// </summary>
public sealed class SecurityHeadersMiddleware
{
    private readonly RequestDelegate _next;
    private readonly bool _isDevelopment;

    public SecurityHeadersMiddleware(
        RequestDelegate next,
        IWebHostEnvironment environment)
    {
        _next = next;
        _isDevelopment = environment.IsDevelopment();
    }

    public Task InvokeAsync(HttpContext context)
    {
        var headers = context.Response.Headers;

        // Stop browsers from guessing a different content type than we sent.
        headers["X-Content-Type-Options"] = "nosniff";

        // The API is never meant to be framed by another site.
        headers["X-Frame-Options"] = "DENY";

        // Do not leak the API URL (and any IDs in it) to third-party sites.
        headers["Referrer-Policy"] = "no-referrer";

        // Disable powerful browser features the API does not need.
        headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()";

        // A JSON API needs no active content. Skip this in Development so the
        // Swagger UI (inline scripts/styles) remains usable.
        if (!_isDevelopment && !context.Request.Path.StartsWithSegments("/swagger"))
        {
            headers["Content-Security-Policy"] =
                "default-src 'none'; frame-ancestors 'none'; base-uri 'none'";
        }

        return _next(context);
    }
}
