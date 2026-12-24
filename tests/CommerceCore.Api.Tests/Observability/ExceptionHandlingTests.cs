using System.Net;
using System.Text.Json;
using CommerceCore.Api.Middleware;
using CommerceCore.Api.Tests.Infrastructure;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.Extensions.Logging;

namespace CommerceCore.Api.Tests.Observability;

/// <summary>
/// Verifies that unhandled exceptions are converted into a generic, consistent
/// ProblemDetails response without leaking exception details.
/// </summary>
public class ExceptionHandlingTests
{
    [Fact]
    public async Task UnhandledException_ReturnsGenericProblemDetailsWithCorrelationId()
    {
        var loggerProvider = new CapturingLoggerProvider();
        using var loggerFactory = LoggerFactory.Create(builder =>
        {
            builder.AddProvider(loggerProvider);
            builder.SetMinimumLevel(LogLevel.Debug);
        });

        var middleware = new ExceptionHandlingMiddleware(
            _ => throw new InvalidOperationException("sensitive internal detail"),
            loggerFactory.CreateLogger<ExceptionHandlingMiddleware>());

        var context = new DefaultHttpContext();
        context.Request.Method = "GET";
        context.Request.Path = "/api/v1/boom";
        context.Items[CorrelationIdMiddleware.ItemKey] = "test-correlation-id";
        context.Response.Body = new MemoryStream();

        await middleware.InvokeAsync(context);

        Assert.Equal(HttpStatusCode.InternalServerError, (HttpStatusCode)context.Response.StatusCode);
        Assert.StartsWith("application/problem+json", context.Response.ContentType);

        context.Response.Body.Position = 0;
        using var document = await JsonDocument.ParseAsync(context.Response.Body);
        var root = document.RootElement;

        Assert.Equal("An unexpected error occurred.", root.GetProperty("title").GetString());
        Assert.Equal(500, root.GetProperty("status").GetInt32());
        Assert.Equal("test-correlation-id", root.GetProperty("correlationId").GetString());

        // The exception message and stack trace must never reach the client.
        context.Response.Body.Position = 0;
        using var reader = new StreamReader(context.Response.Body);
        var rawBody = await reader.ReadToEndAsync();
        Assert.DoesNotContain("sensitive internal detail", rawBody);
        Assert.DoesNotContain("InvalidOperationException", rawBody);

        var entry = Assert.Single(
            loggerProvider.Entries,
            item => item.Level == LogLevel.Error);
        Assert.Contains("test-correlation-id", entry.Message);
        Assert.Contains("GET", entry.Message);
        Assert.Contains("/api/v1/boom", entry.Message);
        Assert.NotNull(entry.Exception);
        Assert.Equal("sensitive internal detail", entry.Exception!.Message);
    }

    [Fact]
    public async Task StartedResponse_IsNotRewrittenAndExceptionIsRethrown()
    {
        var loggerProvider = new CapturingLoggerProvider();
        using var loggerFactory = LoggerFactory.Create(builder =>
        {
            builder.AddProvider(loggerProvider);
            builder.SetMinimumLevel(LogLevel.Debug);
        });

        var middleware = new ExceptionHandlingMiddleware(
            _ => throw new InvalidOperationException("late failure"),
            loggerFactory.CreateLogger<ExceptionHandlingMiddleware>());

        var context = new DefaultHttpContext();
        context.Features.Set<IHttpResponseFeature>(new StartedResponseFeature());
        context.Items[CorrelationIdMiddleware.ItemKey] = "started-correlation-id";

        var exception = await Assert.ThrowsAsync<InvalidOperationException>(
            () => middleware.InvokeAsync(context));

        Assert.Equal("late failure", exception.Message);
        Assert.Single(loggerProvider.Entries, item => item.Level == LogLevel.Error);
    }

    [Fact]
    public async Task ClientCancellation_IsNotLoggedAsServerError()
    {
        var loggerProvider = new CapturingLoggerProvider();
        using var loggerFactory = LoggerFactory.Create(builder =>
        {
            builder.AddProvider(loggerProvider);
            builder.SetMinimumLevel(LogLevel.Debug);
        });

        using var cancellation = new CancellationTokenSource();
        cancellation.Cancel();

        var middleware = new ExceptionHandlingMiddleware(
            _ => throw new OperationCanceledException(cancellation.Token),
            loggerFactory.CreateLogger<ExceptionHandlingMiddleware>());

        var context = new DefaultHttpContext();
        context.RequestAborted = cancellation.Token;
        context.Items[CorrelationIdMiddleware.ItemKey] = "cancelled-correlation-id";
        context.Response.Body = new MemoryStream();

        await middleware.InvokeAsync(context);

        Assert.Equal(0, context.Response.Body.Length);
        Assert.DoesNotContain(loggerProvider.Entries, item => item.Level == LogLevel.Error);
    }

    private sealed class StartedResponseFeature : HttpResponseFeature
    {
        public override bool HasStarted => true;
    }
}
