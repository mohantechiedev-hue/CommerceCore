using System.Text.Json;
using Microsoft.AspNetCore.Mvc;

namespace CommerceCore.Api.Middleware;

/// <summary>
/// Last line of defence for unhandled exceptions.
/// <para>
/// Controllers translate the known business exceptions into specific
/// ProblemDetails responses. Anything that still escapes is logged once with
/// the request's correlation ID and returned to the client as a generic 500
/// ProblemDetails response. Stack traces, exception messages and other
/// internals are never sent to the client.
/// </para>
/// </summary>
public sealed class ExceptionHandlingMiddleware
{
    private static readonly JsonSerializerOptions JsonOptions =
        new(JsonSerializerDefaults.Web);

    private readonly RequestDelegate _next;
    private readonly ILogger<ExceptionHandlingMiddleware> _logger;

    public ExceptionHandlingMiddleware(
        RequestDelegate next,
        ILogger<ExceptionHandlingMiddleware> logger)
    {
        _next = next;
        _logger = logger;
    }

    public async Task InvokeAsync(HttpContext context)
    {
        try
        {
            await _next(context);
        }
        catch (OperationCanceledException) when (context.RequestAborted.IsCancellationRequested)
        {
            // The client disconnected before the response was ready. There is
            // nobody left to send an error to, so do not log this as a fault.
            _logger.LogDebug(
                "Request was cancelled by the client (correlation {CorrelationId}).",
                ResolveCorrelationId(context));
        }
        catch (Exception exception)
        {
            var correlationId = ResolveCorrelationId(context);

            _logger.LogError(
                exception,
                "Unhandled exception while processing {Method} {Path} (correlation {CorrelationId})",
                context.Request.Method,
                context.Request.Path.Value ?? "/",
                correlationId);

            if (context.Response.HasStarted)
            {
                // Part of the response is already on the wire, so it is too
                // late to replace it with ProblemDetails. Let the host abort.
                throw;
            }

            context.Response.Clear();
            context.Response.StatusCode = StatusCodes.Status500InternalServerError;
            context.Response.ContentType = "application/problem+json";

            var problem = new ProblemDetails
            {
                Title = "An unexpected error occurred.",
                Status = StatusCodes.Status500InternalServerError,
                Type = "https://tools.ietf.org/html/rfc9110#section-15.6.1"
            };
            problem.Extensions["correlationId"] = correlationId;

            await context.Response.WriteAsJsonAsync(
                problem,
                JsonOptions,
                "application/problem+json");
        }
    }

    private static string ResolveCorrelationId(HttpContext context)
    {
        return context.Items[CorrelationIdMiddleware.ItemKey] as string
            ?? context.TraceIdentifier;
    }
}
