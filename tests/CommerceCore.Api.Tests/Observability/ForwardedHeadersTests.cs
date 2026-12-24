using System.Net;
using CommerceCore.Api.Tests.Infrastructure;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace CommerceCore.Api.Tests.Observability;

/// <summary>
/// Verifies that forwarded headers are trusted only from the Caddy reverse
/// proxy. Without that restriction a direct client could spoof its IP, which
/// would also let it escape the per-IP rate limiter.
/// </summary>
public class ForwardedHeadersTests
{
    /// <summary>Caddy's fixed address on the Docker network (docker-compose.yml).</summary>
    private const string CaddyProxyIp = "172.28.0.10";

    [Fact]
    public void ConfiguredOptions_OnlyTrustTheCaddyProxy()
    {
        using var factory = CreateFactory();

        var options = factory.Services.GetRequiredService<IOptions<ForwardedHeadersOptions>>().Value;

        Assert.Equal(
            ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto,
            options.ForwardedHeaders);
        Assert.Equal(1, options.ForwardLimit);

        var proxy = Assert.Single(options.KnownProxies);
        Assert.Equal(IPAddress.Parse(CaddyProxyIp), proxy);
        Assert.Empty(options.KnownIPNetworks);
    }

    [Fact]
    public async Task ForwardedHeaders_FromTrustedCaddyProxy_AreApplied()
    {
        var context = CreateContext(IPAddress.Parse(CaddyProxyIp), "203.0.113.25", "https");

        await CreateMiddleware(GetOptions()).Invoke(context);

        Assert.Equal("203.0.113.25", context.Connection.RemoteIpAddress?.ToString());
        Assert.Equal("https", context.Request.Scheme);
    }

    [Fact]
    public async Task ForwardedHeaders_FromUntrustedPeer_AreIgnored()
    {
        var context = CreateContext(IPAddress.Parse("198.51.100.9"), "203.0.113.25", "https");

        await CreateMiddleware(GetOptions()).Invoke(context);

        Assert.Equal("198.51.100.9", context.Connection.RemoteIpAddress?.ToString());
        Assert.Equal("http", context.Request.Scheme);
    }

    [Fact]
    public async Task ForwardedHeaders_FromLoopback_AreIgnoredWhenNotConfigured()
    {
        // The framework trusts loopback implicitly. The application removes
        // that default so only the explicitly configured proxy is trusted.
        var context = CreateContext(IPAddress.Loopback, "203.0.113.25", "https");

        await CreateMiddleware(GetOptions()).Invoke(context);

        Assert.Equal("127.0.0.1", context.Connection.RemoteIpAddress?.ToString());
        Assert.Equal("http", context.Request.Scheme);
    }

    [Fact]
    public void ConfiguredNetworks_TrustOnlyListedCidr()
    {
        using var factory = CreateNetworkFactory();
        var options = factory.Services.GetRequiredService<IOptions<ForwardedHeadersOptions>>().Value;

        Assert.Equal(
            ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto,
            options.ForwardedHeaders);
        Assert.Equal(1, options.ForwardLimit);
        Assert.Empty(options.KnownProxies);
        Assert.Single(options.KnownIPNetworks);
    }

    [Fact]
    public async Task ForwardedHeaders_FromTrustedNetworkProxy_AreApplied()
    {
        using var factory = CreateNetworkFactory();
        var options = factory.Services.GetRequiredService<IOptions<ForwardedHeadersOptions>>().Value;
        var context = CreateContext(IPAddress.Parse("10.20.5.4"), "203.0.113.25", "https");

        await CreateMiddleware(options).Invoke(context);

        Assert.Equal("203.0.113.25", context.Connection.RemoteIpAddress?.ToString());
        Assert.Equal("https", context.Request.Scheme);
    }

    [Fact]
    public async Task ForwardedHeaders_FromAddressOutsideTrustedNetwork_AreIgnored()
    {
        using var factory = CreateNetworkFactory();
        var options = factory.Services.GetRequiredService<IOptions<ForwardedHeadersOptions>>().Value;
        var context = CreateContext(IPAddress.Parse("10.21.5.4"), "203.0.113.25", "https");

        await CreateMiddleware(options).Invoke(context);

        Assert.Equal("10.21.5.4", context.Connection.RemoteIpAddress?.ToString());
        Assert.Equal("http", context.Request.Scheme);
    }

    [Fact]
    public void InvalidKnownNetwork_FailsStartup()
    {
        using var factory = TestHost.CreateWithDatabaseConnectionString(
            TestHost.PlaceholderConnectionString,
            startupSettings: new Dictionary<string, string?>
            {
                ["ForwardedHeaders:KnownNetworks:0"] = "10.20.0.0/99"
            });

        var exception = Assert.Throws<InvalidOperationException>(() => factory.CreateClient());
        Assert.Contains("KnownNetworks", exception.Message);
    }

    [Fact]
    public async Task SpoofedForwardedFor_FromDirectClient_CannotEscapeRateLimit()
    {
        // The request arrives from an untrusted address, not from Caddy.
        using var factory = new FixedRemoteIpFactory(
            IPAddress.Parse("198.51.100.9"),
            generalPermitLimit: 1);
        using var client = factory.CreateClient();

        var first = await GetWithForwardedForAsync(client, "203.0.113.1");
        var second = await GetWithForwardedForAsync(client, "203.0.113.2");

        Assert.Equal(HttpStatusCode.OK, first.StatusCode);

        // A different spoofed IP must not create a fresh rate-limit partition.
        Assert.Equal(HttpStatusCode.TooManyRequests, second.StatusCode);
    }

    [Fact]
    public async Task ForwardedFor_FromTrustedCaddyPeer_PartitionsRateLimitByClientIp()
    {
        using var factory = new FixedRemoteIpFactory(
            IPAddress.Parse(CaddyProxyIp),
            generalPermitLimit: 1);
        using var client = factory.CreateClient();

        var firstClient = await GetWithForwardedForAsync(client, "203.0.113.1");
        var otherClient = await GetWithForwardedForAsync(client, "203.0.113.2");
        var firstClientAgain = await GetWithForwardedForAsync(client, "203.0.113.1");

        Assert.Equal(HttpStatusCode.OK, firstClient.StatusCode);
        Assert.Equal(HttpStatusCode.OK, otherClient.StatusCode);

        // The same forwarded client IP uses the same bucket, which is now full.
        Assert.Equal(HttpStatusCode.TooManyRequests, firstClientAgain.StatusCode);
    }

    private static WebApplicationFactory<Program> CreateFactory()
    {
        return TestHost.CreateWithDatabaseConnectionString(
            TestHost.PlaceholderConnectionString,
            startupSettings: new Dictionary<string, string?>
            {
                ["ForwardedHeaders:KnownProxies:0"] = CaddyProxyIp
            });
    }

    private static WebApplicationFactory<Program> CreateNetworkFactory()
    {
        return TestHost.CreateWithDatabaseConnectionString(
            TestHost.PlaceholderConnectionString,
            startupSettings: new Dictionary<string, string?>
            {
                ["ForwardedHeaders:KnownNetworks:0"] = "10.20.0.0/16"
            });
    }

    private static ForwardedHeadersOptions GetOptions()
    {
        using var factory = CreateFactory();
        return factory.Services.GetRequiredService<IOptions<ForwardedHeadersOptions>>().Value;
    }

    private static ForwardedHeadersMiddleware CreateMiddleware(ForwardedHeadersOptions options)
    {
        return new ForwardedHeadersMiddleware(
            _ => Task.CompletedTask,
            NullLoggerFactory.Instance,
            Options.Create(options));
    }

    private static DefaultHttpContext CreateContext(
        IPAddress remoteIp,
        string forwardedFor,
        string forwardedProto)
    {
        var context = new DefaultHttpContext();
        context.Connection.RemoteIpAddress = remoteIp;
        // DefaultHttpContext starts with an empty scheme; a real Kestrel
        // request starts as plain HTTP before forwarded headers are applied.
        context.Request.Scheme = "http";
        context.Request.Headers["X-Forwarded-For"] = forwardedFor;
        context.Request.Headers["X-Forwarded-Proto"] = forwardedProto;
        return context;
    }

    private static async Task<HttpResponseMessage> GetWithForwardedForAsync(
        HttpClient client,
        string forwardedFor)
    {
        var request = new HttpRequestMessage(HttpMethod.Get, "/api/v1/products");
        request.Headers.TryAddWithoutValidation("X-Forwarded-For", forwardedFor);
        return await client.SendAsync(request);
    }

    /// <summary>
    /// An ApiFactory whose requests appear to come from a fixed peer address,
    /// so forwarded-header behaviour can be tested through the real pipeline.
    /// </summary>
    private sealed class FixedRemoteIpFactory : ApiFactory
    {
        private readonly IPAddress _remoteIp;

        public FixedRemoteIpFactory(IPAddress remoteIp, int generalPermitLimit)
            : base(authPermitLimit: 1000, generalPermitLimit: generalPermitLimit)
        {
            _remoteIp = remoteIp;
        }

        protected override void ConfigureWebHost(IWebHostBuilder builder)
        {
            base.ConfigureWebHost(builder);

            // Mirror the Compose setting: only Caddy's address is trusted.
            // UseSetting runs early enough for the API to register the
            // forwarded-headers middleware while it builds the pipeline.
            builder.UseSetting("ForwardedHeaders:KnownProxies:0", CaddyProxyIp);

            builder.ConfigureServices(services =>
                services.AddSingleton<IStartupFilter>(new RemoteIpStartupFilter(_remoteIp)));
        }

        private sealed class RemoteIpStartupFilter : IStartupFilter
        {
            private readonly IPAddress _remoteIp;

            public RemoteIpStartupFilter(IPAddress remoteIp) => _remoteIp = remoteIp;

            public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next)
            {
                return app =>
                {
                    // Runs before the application pipeline, so the forwarded
                    // headers middleware sees this as the peer address.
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
}
