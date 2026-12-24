using System.Net;
using CommerceCore.Api.Tests.Infrastructure;

namespace CommerceCore.Api.Tests.Observability;

/// <summary>
/// Verifies the defensive response headers added by the API.
/// </summary>
public class SecurityHeadersTests
{
    [Fact]
    public async Task ApiResponse_ContainsSecurityHeaders()
    {
        using var factory = TestHost.CreateWithDatabaseConnectionString(TestHost.PlaceholderConnectionString);
        using var client = factory.CreateClient();

        var response = await client.GetAsync("/api/v1/health");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("nosniff", GetHeader(response, "X-Content-Type-Options"));
        Assert.Equal("DENY", GetHeader(response, "X-Frame-Options"));
        Assert.Equal("no-referrer", GetHeader(response, "Referrer-Policy"));
        Assert.Contains("camera=()", GetHeader(response, "Permissions-Policy"));
        Assert.Contains("microphone=()", GetHeader(response, "Permissions-Policy"));
        Assert.Contains("geolocation=()", GetHeader(response, "Permissions-Policy"));
    }

    [Fact]
    public async Task ErrorResponse_StillContainsSecurityHeaders()
    {
        using var factory = TestHost.CreateWithDatabaseConnectionString(TestHost.PlaceholderConnectionString);
        using var client = factory.CreateClient();

        var response = await client.GetAsync("/api/v1/does-not-exist");

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal("nosniff", GetHeader(response, "X-Content-Type-Options"));
        Assert.Equal("DENY", GetHeader(response, "X-Frame-Options"));
    }

    private static string GetHeader(HttpResponseMessage response, string name)
    {
        return Assert.Single(response.Headers.GetValues(name));
    }
}
