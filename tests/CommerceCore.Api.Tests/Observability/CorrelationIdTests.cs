using System.Net;
using CommerceCore.Api.Middleware;
using CommerceCore.Api.Tests.Infrastructure;

namespace CommerceCore.Api.Tests.Observability;

/// <summary>
/// Integration tests for <see cref="CorrelationIdMiddleware"/>.
/// </summary>
public class CorrelationIdTests
{
    [Fact]
    public async Task RequestWithoutHeader_GetsGeneratedCorrelationId()
    {
        using var factory = TestHost.CreateWithDatabaseConnectionString(TestHost.PlaceholderConnectionString);
        using var client = factory.CreateClient();

        var response = await client.GetAsync("/api/v1/health");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var correlationId = Assert.Single(response.Headers.GetValues(CorrelationIdMiddleware.HeaderName));
        Assert.Matches("^[a-f0-9]{32}$", correlationId);
    }

    [Fact]
    public async Task ValidIncomingCorrelationId_IsEchoed()
    {
        using var factory = TestHost.CreateWithDatabaseConnectionString(TestHost.PlaceholderConnectionString);
        using var client = factory.CreateClient();

        const string incoming = "client-request-1234";
        var request = new HttpRequestMessage(HttpMethod.Get, "/api/v1/health");
        request.Headers.Add(CorrelationIdMiddleware.HeaderName, incoming);

        var response = await client.SendAsync(request);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var correlationId = Assert.Single(response.Headers.GetValues(CorrelationIdMiddleware.HeaderName));
        Assert.Equal(incoming, correlationId);
    }

    [Theory]
    [InlineData("has space")]
    [InlineData("semi;colon")]
    [InlineData("comma,separated")]
    [InlineData("line\r\nbreak")]
    [InlineData("ansi\u001b[31m")]
    public async Task InvalidIncomingCorrelationId_IsReplaced(string invalidValue)
    {
        using var factory = TestHost.CreateWithDatabaseConnectionString(TestHost.PlaceholderConnectionString);
        using var client = factory.CreateClient();

        var request = new HttpRequestMessage(HttpMethod.Get, "/api/v1/health");
        request.Headers.TryAddWithoutValidation(CorrelationIdMiddleware.HeaderName, invalidValue);

        var response = await client.SendAsync(request);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var correlationId = Assert.Single(response.Headers.GetValues(CorrelationIdMiddleware.HeaderName));
        Assert.NotEqual(invalidValue, correlationId);
        Assert.Matches("^[a-f0-9]{32}$", correlationId);
    }

    [Fact]
    public async Task TooLongIncomingCorrelationId_IsReplaced()
    {
        using var factory = TestHost.CreateWithDatabaseConnectionString(TestHost.PlaceholderConnectionString);
        using var client = factory.CreateClient();

        var tooLong = new string('a', CorrelationIdMiddleware.MaxLength + 1);
        var request = new HttpRequestMessage(HttpMethod.Get, "/api/v1/health");
        request.Headers.Add(CorrelationIdMiddleware.HeaderName, tooLong);

        var response = await client.SendAsync(request);

        var correlationId = Assert.Single(response.Headers.GetValues(CorrelationIdMiddleware.HeaderName));
        Assert.NotEqual(tooLong, correlationId);
        Assert.Matches("^[a-f0-9]{32}$", correlationId);
    }

    [Fact]
    public async Task CorrelationId_IsPresentOnNotFoundResponses()
    {
        using var factory = TestHost.CreateWithDatabaseConnectionString(TestHost.PlaceholderConnectionString);
        using var client = factory.CreateClient();

        var response = await client.GetAsync("/api/v1/does-not-exist");

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.True(response.Headers.Contains(CorrelationIdMiddleware.HeaderName));
    }

    [Fact]
    public async Task DifferentRequests_GetDifferentGeneratedIds()
    {
        using var factory = TestHost.CreateWithDatabaseConnectionString(TestHost.PlaceholderConnectionString);
        using var client = factory.CreateClient();

        var first = await client.GetAsync("/api/v1/health");
        var second = await client.GetAsync("/api/v1/health");

        var firstId = Assert.Single(first.Headers.GetValues(CorrelationIdMiddleware.HeaderName));
        var secondId = Assert.Single(second.Headers.GetValues(CorrelationIdMiddleware.HeaderName));

        Assert.NotEqual(firstId, secondId);
    }
}
