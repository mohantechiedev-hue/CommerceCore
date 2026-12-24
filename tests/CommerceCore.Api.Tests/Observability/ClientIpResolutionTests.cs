using System.Net;
using CommerceCore.Api.Security;
using CommerceCore.Api.Tests.Infrastructure;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;

namespace CommerceCore.Api.Tests.Observability;

/// <summary>
/// Verifies the opt-in trusted edge client-IP header used on platforms such as
/// Render. It must be disabled by default, accept only a single valid IP, and
/// drive the same per-IP rate-limit partitions as forwarded headers do behind
/// Caddy.
/// </summary>
public class ClientIpResolutionTests
{
    private const string EdgeHeader = "CF-Connecting-IP";

    [Fact]
    public async Task DisabledByDefault_EdgeHeaderIsIgnored()
    {
        using var factory = CreateFactory(
            trustedHeader: null,
            generalPermitLimit: 1,
            remoteIp: "198.51.100.9");
        using var client = factory.CreateClient();

        var first = await GetWithHeaderAsync(client, EdgeHeader, "203.0.113.1");
        var second = await GetWithHeaderAsync(client, EdgeHeader, "203.0.113.2");

        Assert.Equal(HttpStatusCode.OK, first.StatusCode);

        // A different header value must not create a fresh bucket when the
        // feature is off: both requests share the connection IP partition.
        Assert.Equal(HttpStatusCode.TooManyRequests, second.StatusCode);
    }

    [Fact]
    public async Task TrustedHeader_PartitionsRateLimitByClientIp()
    {
        using var factory = CreateFactory(
            trustedHeader: EdgeHeader,
            generalPermitLimit: 1,
            remoteIp: "10.0.0.5");
        using var client = factory.CreateClient();

        var firstClient = await GetWithHeaderAsync(client, EdgeHeader, "203.0.113.1");
        var otherClient = await GetWithHeaderAsync(client, EdgeHeader, "203.0.113.2");
        var firstClientAgain = await GetWithHeaderAsync(client, EdgeHeader, "203.0.113.1");

        Assert.Equal(HttpStatusCode.OK, firstClient.StatusCode);
        Assert.Equal(HttpStatusCode.OK, otherClient.StatusCode);
        Assert.Equal(HttpStatusCode.TooManyRequests, firstClientAgain.StatusCode);
    }

    [Fact]
    public async Task TrustedHeader_InvalidOrMultipleValues_FallBackToPeerAddress()
    {
        using var factory = CreateFactory(
            trustedHeader: EdgeHeader,
            generalPermitLimit: 2,
            remoteIp: "10.0.0.5");
        using var client = factory.CreateClient();

        // Malformed value: ignored, counts against the peer partition.
        var malformed = await GetWithHeaderAsync(client, EdgeHeader, "not-an-ip");
        Assert.Equal(HttpStatusCode.OK, malformed.StatusCode);

        // Two separate header values: ignored, still the peer partition.
        var multipleValues = await GetWithTwoHeaderValuesAsync(
            client,
            EdgeHeader,
            "203.0.113.1",
            "203.0.113.2");
        Assert.Equal(HttpStatusCode.OK, multipleValues.StatusCode);

        // Comma-separated chain and a fresh peer partition: peer bucket is full.
        var chain = await GetWithHeaderAsync(client, EdgeHeader, "203.0.113.1, 203.0.113.2");
        Assert.Equal(HttpStatusCode.TooManyRequests, chain.StatusCode);

        // A valid single value still resolves its own separate partition.
        var validClient = await GetWithHeaderAsync(client, EdgeHeader, "203.0.113.9");
        Assert.Equal(HttpStatusCode.OK, validClient.StatusCode);
    }

    [Fact]
    public void InvalidTrustedHeaderName_FailsStartup()
    {
        using var factory = TestHost.CreateWithDatabaseConnectionString(
            TestHost.PlaceholderConnectionString,
            startupSettings: new Dictionary<string, string?>
            {
                ["ClientIp:TrustedHeader"] = "CF Connecting-IP"
            });

        var exception = Assert.Throws<InvalidOperationException>(() => factory.CreateClient());
        Assert.Contains("TrustedHeader", exception.Message);
    }

    [Theory]
    [InlineData("CF-Connecting-IP", true)]
    [InlineData("X-Real-IP", true)]
    [InlineData("", false)]
    [InlineData("Bad Header", false)]
    [InlineData("Bad:Header", false)]
    [InlineData("Bad\r\nHeader", false)]
    public void IsValidHeaderName_AcceptsOnlyHeaderTokens(string headerName, bool expected)
    {
        Assert.Equal(expected, ClientIpOptions.IsValidHeaderName(headerName));
    }

    private static WebApplicationFactory<Program> CreateFactory(
        string? trustedHeader,
        int generalPermitLimit,
        string remoteIp)
    {
        var startupSettings = new Dictionary<string, string?>();
        if (trustedHeader is not null)
        {
            startupSettings["ClientIp:TrustedHeader"] = trustedHeader;
        }

        return TestHost.CreateWithDatabaseConnectionString(
            TestHost.PlaceholderConnectionString,
            configure: builder =>
            {
                builder.ConfigureServices(services =>
                {
                    services.Configure<GeneralRateLimitOptions>(options =>
                    {
                        options.GeneralPermitLimit = generalPermitLimit;
                        options.GeneralWindowSeconds = 60;
                    });

                    services.AddSingleton<IStartupFilter>(
                        new RemoteIpStartupFilter(IPAddress.Parse(remoteIp)));
                });
            },
            startupSettings: startupSettings);
    }

    private static Task<HttpResponseMessage> GetWithHeaderAsync(
        HttpClient client,
        string name,
        string value)
    {
        var request = new HttpRequestMessage(HttpMethod.Get, "/api/v1/health");
        request.Headers.TryAddWithoutValidation(name, value);
        return client.SendAsync(request);
    }

    private static Task<HttpResponseMessage> GetWithTwoHeaderValuesAsync(
        HttpClient client,
        string name,
        string first,
        string second)
    {
        var request = new HttpRequestMessage(HttpMethod.Get, "/api/v1/health");
        request.Headers.TryAddWithoutValidation(name, first);
        request.Headers.TryAddWithoutValidation(name, second);
        return client.SendAsync(request);
    }

    /// <summary>
    /// Makes requests appear to arrive from a fixed proxy address, as they do
    /// on a PaaS where the app only sees the platform proxy's private IP.
    /// </summary>
    private sealed class RemoteIpStartupFilter : IStartupFilter
    {
        private readonly IPAddress _remoteIp;

        public RemoteIpStartupFilter(IPAddress remoteIp) => _remoteIp = remoteIp;

        public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next)
        {
            return app =>
            {
                app.Use((context, nextMiddleware) =>
                {
                    context.Connection.RemoteIpAddress = _remoteIp;
                    return nextMiddleware();
                });

                next(app);
            };
        }
    }
}
