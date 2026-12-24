using System.Net;
using CommerceCore.Api.Tests.Infrastructure;

namespace CommerceCore.Api.Tests.RateLimiting;

/// <summary>
/// Verifies the API-wide rate limiter. A small limit is injected through the
/// test factory so the tests stay fast and deterministic.
/// </summary>
public class GeneralRateLimitTests
{
    [Fact]
    public async Task AnonymousRequests_ExceedingGeneralLimit_ReturnTooManyRequests()
    {
        using var factory = new ApiFactory(authPermitLimit: 1000, generalPermitLimit: 2);
        using var client = factory.CreateClient();

        var first = await client.GetAsync("/api/v1/products");
        var second = await client.GetAsync("/api/v1/products");
        var third = await client.GetAsync("/api/v1/products");

        Assert.Equal(HttpStatusCode.OK, first.StatusCode);
        Assert.Equal(HttpStatusCode.OK, second.StatusCode);
        Assert.Equal(HttpStatusCode.TooManyRequests, third.StatusCode);
    }

    [Fact]
    public async Task AuthenticatedRequests_AreAlsoGeneralRateLimited()
    {
        using var factory = new ApiFactory(authPermitLimit: 1000, generalPermitLimit: 2);
        using var client = AuthTestHelper.CreateAdminClient(factory);

        var first = await client.GetAsync("/api/v1/products");
        var second = await client.GetAsync("/api/v1/products");
        var third = await client.GetAsync("/api/v1/products");

        Assert.Equal(HttpStatusCode.OK, first.StatusCode);
        Assert.Equal(HttpStatusCode.OK, second.StatusCode);
        Assert.Equal(HttpStatusCode.TooManyRequests, third.StatusCode);
    }

    [Fact]
    public async Task HealthEndpoints_AreNotGeneralRateLimited()
    {
        using var factory = new ApiFactory(authPermitLimit: 1000, generalPermitLimit: 1);
        using var client = factory.CreateClient();

        for (var i = 0; i < 3; i++)
        {
            var response = await client.GetAsync("/health/live");
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        }
    }
}
