using Microsoft.Extensions.Diagnostics.HealthChecks;

namespace CommerceCore.Api.Health;

/// <summary>
/// Writes a minimal JSON health response containing only the overall status.
/// <para>
/// The default health check writer returns plain text. This writer keeps the
/// response easy to read from Docker/curl or a load balancer while making sure
/// no check descriptions, exception messages or connection details leak out.
/// </para>
/// </summary>
internal static class HealthResponseWriter
{
    public static Task WriteAsync(HttpContext context, HealthReport report)
    {
        context.Response.ContentType = "application/json; charset=utf-8";

        return context.Response.WriteAsJsonAsync(
            new { status = report.Status.ToString() },
            context.RequestAborted);
    }
}
