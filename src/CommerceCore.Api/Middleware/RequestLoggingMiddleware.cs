using System.Diagnostics;

namespace CommerceCore.Api.Middleware;

/// <summary>
/// Writes one structured log line per request with the method, path, status
/// code and duration.
/// <para>
/// Only the path is logged, never the query string, headers, cookies or body,
/// because those can contain tokens or personal data. Unhandled exceptions are
/// logged here and re-thrown to <see cref="ExceptionHandlingMiddleware"/>, which
/// converts them into the final error response.
/// </para>
/// </summary>
public sealed class RequestLoggingMiddleware
{
    private readonly RequestDelegate _next;
    private readonly ILogger<RequestLoggingMiddleware> _logger;

    public RequestLoggingMiddleware(
        RequestDelegate next,
        ILogger<RequestLoggingMiddleware> logger)
    {
        _next = next;
        _logger = logger;
    }

    public async Task InvokeAsync(HttpContext context)
    {
        // Infrastructure probes run every few seconds, so logging each one
        // would drown out real traffic. MapHealthChecks endpoints live under
        // "/health"; the older "/api/v1/health" endpoint is still logged.
        if (context.Request.Path.StartsWithSegments("/health"))
        {
            await _next(context);
            return;
        }

        var correlationId = context.Items[CorrelationIdMiddleware.ItemKey] as string ?? "unknown";
        var method = context.Request.Method;
        var path = context.Request.Path.Value ?? "/";
        var stopwatch = Stopwatch.StartNew();

        try
        {
            await _next(context);
            stopwatch.Stop();

            var statusCode = context.Response.StatusCode;
            var level = statusCode >= StatusCodes.Status500InternalServerError
                ? LogLevel.Error
                : statusCode >= StatusCodes.Status400BadRequest
                    ? LogLevel.Warning
                    : LogLevel.Information;

            _logger.Log(
                level,
                "HTTP {Method} {Path} responded {StatusCode} in {ElapsedMilliseconds:F1} ms (correlation {CorrelationId})",
                method,
                path,
                statusCode,
                stopwatch.Elapsed.TotalMilliseconds,
                correlationId);
        }
        catch (Exception exception)
        {
            stopwatch.Stop();

            _logger.LogError(
                exception,
                "HTTP {Method} {Path} failed after {ElapsedMilliseconds:F1} ms (correlation {CorrelationId})",
                method,
                path,
                stopwatch.Elapsed.TotalMilliseconds,
                correlationId);

            // Let ExceptionHandlingMiddleware convert this into a safe 500.
            throw;
        }
    }
}
