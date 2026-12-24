using System.Net;
using CommerceCore.Api.Tests.Infrastructure;
using Microsoft.AspNetCore.Mvc.Testing;

namespace CommerceCore.Api.Tests;

/// <summary>
/// Integration tests for the health endpoint.
/// <para>
/// WebApplicationFactory boots the real API in memory (no network port) so the
/// test exercises the same startup code, routing, and controller pipeline that
/// production uses.
/// </para>
/// </summary>
public class HealthEndpointTests : IDisposable
{
    private readonly WebApplicationFactory<Program> _factory;
    private readonly HttpClient _client;

    public HealthEndpointTests()
    {
        // TestHost supplies the startup connection string through the host
        // configuration, so this test does not depend on developer secrets.
        _factory = TestHost.CreateWithDatabaseConnectionString(TestHost.PlaceholderConnectionString);
        _client = _factory.CreateClient();
    }

    [Fact]
    public async Task GetHealth_ReturnsOkWithHealthyStatus()
    {
        var response = await _client.GetAsync("/api/v1/health");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);

        var body = await response.Content.ReadAsStringAsync();
        Assert.Contains("Healthy", body);
    }

    public void Dispose()
    {
        _client.Dispose();
        _factory.Dispose();
    }
}
