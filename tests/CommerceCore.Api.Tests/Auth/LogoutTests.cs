using System.Net;
using System.Net.Http.Headers;
using CommerceCore.Api.Data;
using CommerceCore.Api.Security;
using CommerceCore.Api.Services;
using CommerceCore.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace CommerceCore.Api.Tests.Auth;

/// <summary>
/// Integration tests for logout behavior and cookie clearing.
/// </summary>
public class LogoutTests : IClassFixture<ApiFactory>
{
    private readonly ApiFactory _factory;

    public LogoutTests(ApiFactory factory)
    {
        _factory = factory;
    }

    [Fact]
    public async Task Logout_ValidCookie_Returns204_RevokesTokenWithLogoutReason()
    {
        var client = _factory.CreateClient();
        var email = AuthTestHelper.UniqueEmail("logout");
        await AuthTestHelper.RegisterAsync(client, email, AuthTestHelper.CustomerPassword);
        var (auth, cookie) = await AuthTestHelper.LoginWithCookieAsync(client, email, AuthTestHelper.CustomerPassword);

        Assert.False(string.IsNullOrWhiteSpace(cookie));

        await AuthTestHelper.LogoutAsync(client, cookie);

        // Token should be revoked with reason "Logout"
        await AssertTokenRevokedWithReason(cookie, RefreshTokenRevocationReason.Logout);
    }

    [Fact]
    public async Task Logout_ClearsCookie_WithMatchingOptions()
    {
        var client = _factory.CreateClient();
        var email = AuthTestHelper.UniqueEmail("logout-clear");
        await AuthTestHelper.RegisterAsync(client, email, AuthTestHelper.CustomerPassword);
        var (auth, cookie) = await AuthTestHelper.LoginWithCookieAsync(client, email, AuthTestHelper.CustomerPassword);

        var request = new HttpRequestMessage(HttpMethod.Post, "/api/v1/auth/logout");
        request.Headers.Add("X-CSRF-Protection", "1");
        AuthTestHelper.AddCookieHeader(request, "cc_refresh", cookie);
        var response = await client.SendAsync(request);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);

        // Cookie should be cleared (expired in the past)
        var cookies = response.Headers.GetValues("Set-Cookie").ToList();
        var clearCookie = cookies.FirstOrDefault(c => c.StartsWith("cc_refresh="));
        Assert.NotNull(clearCookie);
        Assert.Contains("expires=", clearCookie!, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task Logout_Twice_Returns204_BothTimes()
    {
        var client = _factory.CreateClient();
        var email = AuthTestHelper.UniqueEmail("logout-twice");
        await AuthTestHelper.RegisterAsync(client, email, AuthTestHelper.CustomerPassword);
        var (auth, cookie) = await AuthTestHelper.LoginWithCookieAsync(client, email, AuthTestHelper.CustomerPassword);

        await AuthTestHelper.LogoutAsync(client, cookie);
        await AuthTestHelper.LogoutAsync(client, cookie); // Should not throw

        // Both should return 204 (no exception)
    }

    [Fact]
    public async Task Logout_NoCookie_Returns204()
    {
        var client = _factory.CreateClient();
        // No cookie set

        await AuthTestHelper.LogoutAsync(client, string.Empty);
        // Should succeed silently
    }

    [Fact]
    public async Task Logout_StaleOrMalformedCookie_Returns204()
    {
        var client = _factory.CreateClient();

        await AuthTestHelper.LogoutAsync(client, "malformed-token");
        // Should succeed silently
    }

    [Fact]
    public async Task Logout_WithoutCsrfHeader_Returns403()
    {
        var client = _factory.CreateClient();
        var email = AuthTestHelper.UniqueEmail("logout-no-csrf");
        await AuthTestHelper.RegisterAsync(client, email, AuthTestHelper.CustomerPassword);
        var (auth, cookie) = await AuthTestHelper.LoginWithCookieAsync(client, email, AuthTestHelper.CustomerPassword);

        var request = new HttpRequestMessage(HttpMethod.Post, "/api/v1/auth/logout");
        // No X-CSRF-Protection header
        AuthTestHelper.AddCookieHeader(request, "cc_refresh", cookie);
        var response = await client.SendAsync(request);

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Fact]
    public async Task Logout_DoesNotRevokeOtherDevicesToken()
    {
        // Simulate two devices: same family, different tokens
        var email = AuthTestHelper.UniqueEmail("multi-session");
        var clientA = _factory.CreateClient();
        var clientB = _factory.CreateClient();
        await AuthTestHelper.RegisterAsync(clientA, email, AuthTestHelper.CustomerPassword);
        var (auth1, cookieA) = await AuthTestHelper.LoginWithCookieAsync(clientA, email, AuthTestHelper.CustomerPassword);
        var (auth2, cookieB) = await AuthTestHelper.LoginWithCookieAsync(clientB, email, AuthTestHelper.CustomerPassword);

        Assert.NotEqual(cookieA, cookieB); // Different families

        // Logout session A
        await AuthTestHelper.LogoutAsync(clientA, cookieA);

        // Session B's token should still be active
        await AssertTokenActive(cookieB);

        // Session A's token should be revoked with Logout reason
        await AssertTokenRevokedWithReason(cookieA, RefreshTokenRevocationReason.Logout);
    }

    [Fact]
    public async Task Login_After_Logout_IssuesNewFamily_AndWorksNormally()
    {
        var email = AuthTestHelper.UniqueEmail("login-after-logout");
        var client = _factory.CreateClient();
        await AuthTestHelper.RegisterAsync(client, email, AuthTestHelper.CustomerPassword);
        var (auth, cookie1) = await AuthTestHelper.LoginWithCookieAsync(client, email, AuthTestHelper.CustomerPassword);

        // Logout
        await AuthTestHelper.LogoutAsync(client, cookie1);

        // Login again
        var client2 = _factory.CreateClient();
        var (auth2, cookie2) = await AuthTestHelper.LoginWithCookieAsync(client2, email, AuthTestHelper.CustomerPassword);

        Assert.NotEqual(cookie1, cookie2); // New family

        // Old token should be revoked with Logout
        await AssertTokenRevokedWithReason(cookie1, RefreshTokenRevocationReason.Logout);

        // New token should work for refresh
        var (newAuth, newCookie) = await AuthTestHelper.RefreshAsync(client2, cookie2);

        Assert.NotNull(newAuth);
    }

    // ========== Private helpers ==========

    private async Task AssertTokenRevokedWithReason(string rawToken, string expectedReason)
    {
        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<CommerceCore.Api.Data.AppDbContext>();

        var hash = HashToken(rawToken);
        var token = await db.RefreshTokens.FirstOrDefaultAsync(rt => rt.TokenHash == hash);

        Assert.NotNull(token);
        Assert.NotNull(token!.RevokedAtUtc);
        Assert.Equal(expectedReason, token.RevocationReason);
    }

    private async Task AssertTokenActive(string rawToken)
    {
        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<CommerceCore.Api.Data.AppDbContext>();

        var hash = HashToken(rawToken);
        var token = await db.RefreshTokens.FirstOrDefaultAsync(rt => rt.TokenHash == hash);

        Assert.NotNull(token);
        Assert.Null(token!.RevokedAtUtc);
    }

    private static string HashToken(string rawToken)
    {
        using var sha = System.Security.Cryptography.SHA256.Create();
        var hash = sha.ComputeHash(System.Text.Encoding.UTF8.GetBytes(rawToken));
        return Convert.ToHexString(hash).ToLowerInvariant();
    }
}