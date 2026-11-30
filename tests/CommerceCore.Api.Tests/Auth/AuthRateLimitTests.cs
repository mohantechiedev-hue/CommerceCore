using System.Net;
using System.Net.Http.Json;
using CommerceCore.Api.Dtos.Auth;
using CommerceCore.Api.Tests.Infrastructure;

namespace CommerceCore.Api.Tests.Auth;

/// <summary>
/// Verifies the per-IP rate limiter on the authentication endpoints.
/// This test uses its own factory with a tiny limit so it does not slow down
/// or interfere with the other tests.
/// </summary>
public class AuthRateLimitTests
{
    [Fact]
    public async Task Login_ExceedingLimit_ReturnsTooManyRequests()
    {
        // Two requests per window: the first two are processed, the third is rejected.
        using var factory = new ApiFactory(authPermitLimit: 2);
        var client = factory.CreateClient();

        var first = await client.PostAsJsonAsync("/api/v1/auth/login", new LoginRequest
        {
            Email = AuthTestHelper.UniqueEmail("limit"),
            Password = AuthTestHelper.CustomerPassword
        });
        var second = await client.PostAsJsonAsync("/api/v1/auth/login", new LoginRequest
        {
            Email = AuthTestHelper.UniqueEmail("limit"),
            Password = AuthTestHelper.CustomerPassword
        });

        Assert.Equal(HttpStatusCode.Unauthorized, first.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, second.StatusCode);

        var third = await client.PostAsJsonAsync("/api/v1/auth/login", new LoginRequest
        {
            Email = AuthTestHelper.UniqueEmail("limit"),
            Password = AuthTestHelper.CustomerPassword
        });

        Assert.Equal(HttpStatusCode.TooManyRequests, third.StatusCode);
    }
}
