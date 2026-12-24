using System.Net;
using CommerceCore.Api.Middleware;
using CommerceCore.Api.Tests.Infrastructure;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Logging;

namespace CommerceCore.Api.Tests.Observability;

/// <summary>
/// Verifies that request logging captures the useful fields and carries the
/// correlation ID in a structured scope.
/// </summary>
public class RequestLoggingTests
{
    [Fact]
    public async Task Request_ProducesStructuredLogWithCorrelationId()
    {
        var loggerProvider = new CapturingLoggerProvider();

        using var factory = TestHost.CreateWithDatabaseConnectionString(
            TestHost.PlaceholderConnectionString,
            builder => builder.ConfigureLogging(logging =>
            {
                logging.AddProvider(loggerProvider);
                logging.SetMinimumLevel(LogLevel.Information);
            }));

        using var client = factory.CreateClient();
        var response = await client.GetAsync("/api/v1/health");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var correlationId = Assert.Single(response.Headers.GetValues(CorrelationIdMiddleware.HeaderName));

        var entry = Assert.Single(
            loggerProvider.Entries,
            entry => entry.Category == typeof(RequestLoggingMiddleware).FullName);

        Assert.Equal(LogLevel.Information, entry.Level);
        Assert.Contains("GET", entry.Message);
        Assert.Contains("/api/v1/health", entry.Message);
        Assert.Contains("200", entry.Message);
        Assert.Contains(correlationId, entry.Message);

        // The correlation ID must also be available as a structured scope
        // property, not only inside the rendered message.
        Assert.Contains(entry.Scopes, scope =>
            scope is IDictionary<string, object> values &&
            values.ContainsKey(CorrelationIdMiddleware.ItemKey) &&
            Equals(values[CorrelationIdMiddleware.ItemKey], correlationId));
    }

    [Fact]
    public async Task UnhandledException_IsLoggedWithCorrelationIdAndRethrown()
    {
        var loggerProvider = new CapturingLoggerProvider();
        using var loggerFactory = LoggerFactory.Create(builder =>
        {
            builder.AddProvider(loggerProvider);
            builder.SetMinimumLevel(LogLevel.Information);
        });

        var logger = loggerFactory.CreateLogger<RequestLoggingMiddleware>();
        var middleware = new RequestLoggingMiddleware(
            _ => throw new InvalidOperationException("boom"),
            logger);

        var context = new DefaultHttpContext();
        context.Items[CorrelationIdMiddleware.ItemKey] = "test-correlation-id";

        var exception = await Assert.ThrowsAsync<InvalidOperationException>(
            () => middleware.InvokeAsync(context));

        Assert.Equal("boom", exception.Message);

        var entry = Assert.Single(loggerProvider.Entries, entry => entry.Level == LogLevel.Error);
        Assert.Contains("failed after", entry.Message);
        Assert.Contains("test-correlation-id", entry.Message);
        Assert.NotNull(entry.Exception);
        Assert.Equal("boom", entry.Exception!.Message);
    }
}
