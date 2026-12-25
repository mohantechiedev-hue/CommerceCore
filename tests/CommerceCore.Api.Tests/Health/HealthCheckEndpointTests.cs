using System.Net;
using CommerceCore.Api.Data;
using CommerceCore.Api.Tests.Infrastructure;

namespace CommerceCore.Api.Tests.Health;

/// <summary>
/// Integration tests for the liveness and readiness endpoints.
/// </summary>
public class HealthCheckEndpointTests : IClassFixture<ApiFactory>
{
    private readonly ApiFactory _factory;

    public HealthCheckEndpointTests(ApiFactory factory)
    {
        _factory = factory;
    }

    [Fact]
    public async Task Live_ReturnsOkWithoutDatabase()
    {
        using var client = _factory.CreateClient();

        var response = await client.GetAsync("/health/live");
        var body = await response.Content.ReadAsStringAsync();

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Contains("Healthy", body);
        Assert.DoesNotContain("Server=", body);
        Assert.DoesNotContain("Password", body);
    }

    [Fact]
    public async Task Ready_WithDatabaseAvailable_ReturnsOk()
    {
        using var client = _factory.CreateClient();

        var response = await client.GetAsync("/health/ready");
        var body = await response.Content.ReadAsStringAsync();

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Contains("Healthy", body);

        // Readiness must not leak connection details.
        Assert.DoesNotContain("Server=", body);
        Assert.DoesNotContain("Password", body);
        Assert.DoesNotContain("CommerceCoreTests_", body);
    }

    [Fact]
    public async Task Ready_WithDatabaseUnavailable_ReturnsServiceUnavailable()
    {
        const string unreachableConnectionString =
            "Server=127.0.0.1,1;Database=CommerceCoreUnavailable;User Id=sa;" +
            "Password=NotARealPassword1!;Encrypt=False;Connect Timeout=1;TrustServerCertificate=True";

        using var factory = TestHost.CreateWithDatabaseConnectionString(
            unreachableConnectionString,
            provider: DatabaseProvider.SqlServer);
        using var client = factory.CreateClient();

        var response = await client.GetAsync("/health/ready");
        var body = await response.Content.ReadAsStringAsync();

        Assert.Equal(HttpStatusCode.ServiceUnavailable, response.StatusCode);
        Assert.Contains("Unhealthy", body);

        // The public response must not include exception or connection details.
        Assert.DoesNotContain("Server=", body);
        Assert.DoesNotContain("Password", body);
        Assert.DoesNotContain("SqlException", body);
        Assert.DoesNotContain("127.0.0.1", body);
    }

    [Fact]
    public async Task Ready_WithPostgreSqlUnavailable_ReturnsServiceUnavailable()
    {
        const string unreachableConnectionString =
            "Host=127.0.0.1;Port=1;Database=CommerceCoreUnavailable;" +
            "Username=unavailable;Password=NotARealPassword1!;Timeout=1;Pooling=false";

        using var factory = TestHost.CreateWithDatabaseConnectionString(
            unreachableConnectionString,
            provider: DatabaseProvider.PostgreSql);
        using var client = factory.CreateClient();

        var response = await client.GetAsync("/health/ready");
        var body = await response.Content.ReadAsStringAsync();

        Assert.Equal(HttpStatusCode.ServiceUnavailable, response.StatusCode);
        Assert.Contains("Unhealthy", body);

        // The public response must not include exception or connection details.
        Assert.DoesNotContain("Host=", body);
        Assert.DoesNotContain("Password", body);
        Assert.DoesNotContain("PostgresException", body);
        Assert.DoesNotContain("127.0.0.1", body);
    }
}
