using System.Net;
using CommerceCore.Api.Tests.Infrastructure;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace CommerceCore.Api.Tests.Observability;

/// <summary>
/// Startup configuration checks added for Render/cloud hosting: the platform
/// PORT variable must be validated, and a valid port must not disturb startup.
/// </summary>
public class StartupConfigurationTests
{
    [Theory]
    [InlineData("abc")]
    [InlineData("0")]
    [InlineData("65536")]
    [InlineData("-1")]
    [InlineData("10000.5")]
    public void InvalidPort_FailsStartup(string port)
    {
        using var factory = TestHost.CreateWithDatabaseConnectionString(
            TestHost.PlaceholderConnectionString,
            startupSettings: new Dictionary<string, string?>
            {
                ["PORT"] = port
            });

        var exception = Assert.Throws<InvalidOperationException>(() => factory.CreateClient());
        Assert.Contains("PORT", exception.Message);
    }

    [Fact]
    public async Task ValidPort_IsAcceptedAndAppServesLiveness()
    {
        using var factory = TestHost.CreateWithDatabaseConnectionString(
            TestHost.PlaceholderConnectionString,
            startupSettings: new Dictionary<string, string?>
            {
                ["PORT"] = "10000"
            });
        using var client = factory.CreateClient();

        var response = await client.GetAsync("/health/live");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Contains("Healthy", await response.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task ProductionEnvironment_LoadsProductionSettingsAndDisablesSwagger()
    {
        using var factory = TestHost.CreateWithDatabaseConnectionString(
            TestHost.PlaceholderConnectionString,
            configure: builder => builder.UseEnvironment("Production"));

        // appsettings.Production.json is loaded and configures JSON console
        // logging for cloud log collectors such as Render's.
        var configuration = factory.Services.GetRequiredService<IConfiguration>();
        Assert.Equal("json", configuration["Logging:Console:FormatterName"]);

        using var client = factory.CreateClient();

        var health = await client.GetAsync("/api/v1/health");
        Assert.Equal(HttpStatusCode.OK, health.StatusCode);
        Assert.Contains(
            "default-src 'none'",
            string.Join(",", health.Headers.GetValues("Content-Security-Policy")));

        // Interactive API documentation must not be exposed in Production.
        var swagger = await client.GetAsync("/swagger/index.html");
        Assert.Equal(HttpStatusCode.NotFound, swagger.StatusCode);
    }
}
