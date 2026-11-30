using System.Net;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;

namespace CommerceCore.Api.Tests;

/// <summary>
/// Integration tests for the health endpoint.
/// <para>
/// WebApplicationFactory boots the real API in memory (no network port) so the
/// test exercises the same startup code, routing, and controller pipeline that
/// production uses.
/// </para>
/// </summary>
public class HealthEndpointTests : IClassFixture<WebApplicationFactory<Program>>
{
    private readonly HttpClient _client;

    public HealthEndpointTests(WebApplicationFactory<Program> factory)
    {
        // The API refuses to start without a connection string. Tests never
        // touch the database, so a local placeholder is enough to boot it.
        var configuredFactory = factory.WithWebHostBuilder(builder =>
        {
            builder.ConfigureAppConfiguration((_, configuration) =>
            {
                configuration.AddInMemoryCollection(new Dictionary<string, string?>
                {
                    ["ConnectionStrings:DefaultConnection"] =
                        "Server=(localdb)\\MSSQLLocalDB;Database=CommerceCoreTests;Trusted_Connection=True;TrustServerCertificate=True",

                    // Startup refuses to run without a signing key. The health
                    // endpoint does not use it, but the host must still boot.
                    ["Jwt:Key"] = Infrastructure.ApiFactory.TestJwtKey
                });
            });
        });

        _client = configuredFactory.CreateClient();
    }

    [Fact]
    public async Task GetHealth_ReturnsOkWithHealthyStatus()
    {
        var response = await _client.GetAsync("/api/v1/health");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);

        var body = await response.Content.ReadAsStringAsync();
        Assert.Contains("Healthy", body);
    }
}
