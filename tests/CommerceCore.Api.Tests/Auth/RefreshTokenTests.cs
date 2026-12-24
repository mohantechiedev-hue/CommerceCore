using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using CommerceCore.Api.Data;
using CommerceCore.Api.Dtos.Auth;
using CommerceCore.Api.Models;
using CommerceCore.Api.Security;
using CommerceCore.Api.Tests.Infrastructure;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace CommerceCore.Api.Tests.Auth;

/// <summary>
/// Integration tests for refresh token rotation, reuse detection, and logout discrimination.
/// </summary>
public class RefreshTokenTests : IClassFixture<ApiFactory>
{
    private readonly ApiFactory _factory;

    public RefreshTokenTests(ApiFactory factory)
    {
        _factory = factory;
    }

    [Fact]
    public async Task Register_Returns201_AndSetsRefreshCookie()
    {
        var client = _factory.CreateClient();
        var email = AuthTestHelper.UniqueEmail("register-cookie");

        var response = await client.PostAsJsonAsync("/api/v1/auth/register", new RegisterRequest
        {
            Email = email,
            Password = AuthTestHelper.CustomerPassword,
            FirstName = "Cookie",
            LastName = "Test"
        });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);

        // Cookie should be present
        var cookies = response.Headers.GetValues("Set-Cookie").ToList();
        Assert.Contains(cookies, c => c.StartsWith("cc_refresh="));
    }

    [Fact]
    public async Task Login_Returns200_AndSetsRefreshCookie()
    {
        var client = _factory.CreateClient();
        var email = AuthTestHelper.UniqueEmail("login-cookie");
        await AuthTestHelper.RegisterAsync(client, email, AuthTestHelper.CustomerPassword);

        var response = await client.PostAsJsonAsync("/api/v1/auth/login", new LoginRequest
        {
            Email = email,
            Password = AuthTestHelper.CustomerPassword
        });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);

        var cookies = response.Headers.GetValues("Set-Cookie").ToList();
        Assert.Contains(cookies, c => c.StartsWith("cc_refresh="));
    }

    [Fact]
    public async Task Refresh_ValidCookie_Returns200_NewAccessToken_AndNewCookie()
    {
        var client = _factory.CreateClient();
        var email = AuthTestHelper.UniqueEmail("refresh");
        await AuthTestHelper.RegisterAsync(client, email, AuthTestHelper.CustomerPassword);
        var (auth, refreshCookie) = await AuthTestHelper.LoginWithCookieAsync(client, email, AuthTestHelper.CustomerPassword);

        // Refresh with CSRF header
        var (newAuth, newCookie) = await AuthTestHelper.RefreshAsync(client, refreshCookie);

        Assert.NotNull(newAuth);
        Assert.False(string.IsNullOrWhiteSpace(newAuth!.AccessToken));
        Assert.Equal("Bearer", newAuth.TokenType);
        Assert.Equal(900, newAuth.ExpiresInSeconds);

        // New cookie should be different from old
        Assert.False(string.IsNullOrWhiteSpace(newCookie));
        Assert.NotEqual(refreshCookie, newCookie);

        // Old token should be revoked in database
        await AssertTokenRevokedWithReason(refreshCookie, RefreshTokenRevocationReason.Rotated);
        await AssertNoFamilyRevocation(refreshCookie);
    }

    [Fact]
    public async Task Refresh_RotatedTokenPresentedAgain_Returns401_AndRevokesFamily()
    {
        var client = _factory.CreateClient();
        var email = AuthTestHelper.UniqueEmail("reuse");
        await AuthTestHelper.RegisterAsync(client, email, AuthTestHelper.CustomerPassword);
        var (auth, refreshCookie) = await AuthTestHelper.LoginWithCookieAsync(client, email, AuthTestHelper.CustomerPassword);

        // First refresh - succeeds, rotates the token
        var (newAuth, cookie1) = await AuthTestHelper.RefreshAsync(client, refreshCookie);
        Assert.NotNull(newAuth);

        // Second refresh with the ROTATED token (original login cookie) -> should fail with reuse detection
        var client2 = _factory.CreateClient();
        var (auth2, cookie2) = await AuthTestHelper.RefreshAsync(client2, refreshCookie);
        Assert.Null(auth2); // Should return 401

        // The family should be fully revoked (ReuseDetected)
        await AssertFamilyRevokedWithReason(RefreshTokenRevocationReason.ReuseDetected, refreshCookie);
    }

    [Fact]
    public async Task Refresh_ExpiredToken_Returns401_DoesNotRevokeFamily()
    {
        var client = _factory.CreateClient();
        var email = AuthTestHelper.UniqueEmail("expired");
        await AuthTestHelper.RegisterAsync(client, email, AuthTestHelper.CustomerPassword);
        var (auth, cookie) = await AuthTestHelper.LoginWithCookieAsync(client, email, AuthTestHelper.CustomerPassword);

        // Manually expire the token in the database
        await ExpireTokenInDatabase(cookie);

        var client2 = _factory.CreateClient();
        var (auth2, newCookie) = await AuthTestHelper.RefreshAsync(client2, cookie);

        Assert.Null(auth2); // Should return 401

        // The token should be marked Expired, but no family revocation
        await AssertTokenRevokedWithReason(cookie, RefreshTokenRevocationReason.Expired);
        await AssertNoFamilyRevocation(cookie);
    }

    [Fact]
    public async Task Refresh_LogoutRevokedToken_Returns401_DoesNotRevokeFamily()
    {
        var client = _factory.CreateClient();
        var email = AuthTestHelper.UniqueEmail("logout-revoked");
        await AuthTestHelper.RegisterAsync(client, email, AuthTestHelper.CustomerPassword);
        var (auth, cookie) = await AuthTestHelper.LoginWithCookieAsync(client, email, AuthTestHelper.CustomerPassword);

        // Logout
        await AuthTestHelper.LogoutAsync(client, cookie);

        // Try to refresh with the logout-revoked token
        var client2 = _factory.CreateClient();
        var (auth2, newCookie) = await AuthTestHelper.RefreshAsync(client2, cookie);

        Assert.Null(auth2); // Should return 401

        // The token should be marked Logout, but family NOT revoked
        await AssertTokenRevokedWithReason(cookie, RefreshTokenRevocationReason.Logout);
        await AssertNoFamilyRevocation(cookie);
    }

    [Fact]
    public async Task Refresh_AlreadyReusedToken_Returns401_NoFurtherChanges()
    {
        var client = _factory.CreateClient();
        var email = AuthTestHelper.UniqueEmail("already-reused");
        await AuthTestHelper.RegisterAsync(client, email, AuthTestHelper.CustomerPassword);
        var (auth, cookie) = await AuthTestHelper.LoginWithCookieAsync(client, email, AuthTestHelper.CustomerPassword);

        // First refresh - succeeds, rotates token
        var (newAuth, cookie1) = await AuthTestHelper.RefreshAsync(client, cookie);
        Assert.NotNull(newAuth);

        // Second refresh with ROTATED token (original cookie) -> family revoked due to reuse detection
        var client2 = _factory.CreateClient();
        var (auth2, cookie2) = await AuthTestHelper.RefreshAsync(client2, cookie);
        Assert.Null(auth2);

        // Third attempt with same rotated token -> still 401, no further changes
        var (auth3, cookie3) = await AuthTestHelper.RefreshAsync(client2, cookie);
        Assert.Null(auth3);

        // Family should still be marked ReuseDetected
        await AssertFamilyRevokedWithReason(RefreshTokenRevocationReason.ReuseDetected, cookie);
    }

    [Fact]
    public async Task Refresh_InactiveCustomer_Returns401_MarksInactiveCustomer()
    {
        var client = _factory.CreateClient();
        var email = AuthTestHelper.UniqueEmail("inactive");
        await AuthTestHelper.RegisterAsync(client, email, AuthTestHelper.CustomerPassword);
        var (auth, cookie) = await AuthTestHelper.LoginWithCookieAsync(client, email, AuthTestHelper.CustomerPassword);

        // Deactivate the customer
        await DeactivateCustomer(auth.Customer.Email);

        var client2 = _factory.CreateClient();
        var (auth2, newCookie) = await AuthTestHelper.RefreshAsync(client2, cookie);

        Assert.Null(auth2); // Should return 401

        // Token should be marked InactiveCustomer
        await AssertTokenRevokedWithReason(cookie, RefreshTokenRevocationReason.InactiveCustomer);
        await AssertNoFamilyRevocation(cookie);
    }

    [Fact]
    public async Task Refresh_NoCookie_Returns401()
    {
        var client = _factory.CreateClient();
        var (auth, newCookie) = await AuthTestHelper.RefreshAsync(client, string.Empty);

        Assert.Null(auth); // Should return 401
    }

    [Fact]
    public async Task Refresh_MalformedCookie_Returns401()
    {
        var client = _factory.CreateClient();
        var (auth, newCookie) = await AuthTestHelper.RefreshAsync(client, "not-a-valid-token");

        Assert.Null(auth); // Should return 401
    }

    [Fact]
    public async Task Refresh_WithoutCsrfHeader_Returns403()
    {
        var client = _factory.CreateClient();
        var email = AuthTestHelper.UniqueEmail("no-csrf");
        await AuthTestHelper.RegisterAsync(client, email, AuthTestHelper.CustomerPassword);
        var (auth, refreshCookie) = await AuthTestHelper.LoginWithCookieAsync(client, email, AuthTestHelper.CustomerPassword);

        var request = new HttpRequestMessage(HttpMethod.Post, "/api/v1/auth/refresh");
        // No X-CSRF-Protection header
        AuthTestHelper.AddCookieHeader(request, "cc_refresh", refreshCookie);
        var response = await client.SendAsync(request);

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Fact]
    public async Task Refresh_WithWrongCsrfValue_Returns403()
    {
        var client = _factory.CreateClient();
        var email = AuthTestHelper.UniqueEmail("wrong-csrf");
        await AuthTestHelper.RegisterAsync(client, email, AuthTestHelper.CustomerPassword);
        var (auth, refreshCookie) = await AuthTestHelper.LoginWithCookieAsync(client, email, AuthTestHelper.CustomerPassword);

        var request = new HttpRequestMessage(HttpMethod.Post, "/api/v1/auth/refresh");
        request.Headers.Add("X-CSRF-Protection", "wrong-value");
        AuthTestHelper.AddCookieHeader(request, "cc_refresh", refreshCookie);
        var response = await client.SendAsync(request);

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Fact]
    public async Task Refresh_ResponseBody_ContainsNoRefreshToken()
    {
        var client = _factory.CreateClient();
        var email = AuthTestHelper.UniqueEmail("no-token-in-body");
        await AuthTestHelper.RegisterAsync(client, email, AuthTestHelper.CustomerPassword);
        var (auth, refreshCookie) = await AuthTestHelper.LoginWithCookieAsync(client, email, AuthTestHelper.CustomerPassword);

        var (newAuth, newCookie) = await AuthTestHelper.RefreshAsync(client, refreshCookie);

        Assert.NotNull(newAuth);

        var request = new HttpRequestMessage(HttpMethod.Post, "/api/v1/auth/refresh");
        request.Headers.Add("X-CSRF-Protection", "1");
        AuthTestHelper.AddCookieHeader(request, "cc_refresh", newCookie);
        var response = await client.SendAsync(request);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);

        var json = await response.Content.ReadAsStringAsync();
        Assert.DoesNotContain("refresh", json, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("cc_refresh", json, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("refreshToken", json, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("refresh_token", json, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task Refresh_ParallelRequests_SameCookie_ExactlyOneSucceeds()
    {
        var client = _factory.CreateClient();
        var email = AuthTestHelper.UniqueEmail("parallel");
        await AuthTestHelper.RegisterAsync(client, email, AuthTestHelper.CustomerPassword);
        var (auth, cookie) = await AuthTestHelper.LoginWithCookieAsync(client, email, AuthTestHelper.CustomerPassword);

        // Fire two concurrent refreshes with the same cookie
        var client1 = _factory.CreateClient();
        var client2 = _factory.CreateClient();

        var task1 = AuthTestHelper.RefreshAsync(client1, cookie);
        var task2 = AuthTestHelper.RefreshAsync(client2, cookie);

        await Task.WhenAll(task1, task2);

        var result1 = task1.Result;
        var result2 = task2.Result;

        // Exactly one should succeed (200), one should fail (401)
        var successCount = (result1.Auth != null ? 1 : 0) + (result2.Auth != null ? 1 : 0);
        var failCount = (result1.Auth == null ? 1 : 0) + (result2.Auth == null ? 1 : 0);

        Assert.Equal(1, successCount);
        Assert.Equal(1, failCount);

        // The family should be fully revoked due to reuse detection on the loser
        await AssertFamilyRevokedWithReason(RefreshTokenRevocationReason.ReuseDetected, cookie);
    }

    [Fact]
    public async Task Refresh_AccessTokenRole_MatchesCurrentDatabaseRole()
    {
        var client = _factory.CreateClient();
        var email = AuthTestHelper.UniqueEmail("role-match");
        await AuthTestHelper.RegisterAsync(client, email, AuthTestHelper.CustomerPassword);
        var (auth, refreshCookie) = await AuthTestHelper.LoginWithCookieAsync(client, email, AuthTestHelper.CustomerPassword);

        var (newAuth, newCookie) = await AuthTestHelper.RefreshAsync(client, refreshCookie);

        Assert.NotNull(newAuth);
        Assert.Equal(Roles.Customer, newAuth!.Customer.Role);
    }

    // ========== Private helpers ==========

    private async Task AssertTokenRevokedWithReason(string rawToken, string expectedReason)
    {
        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        var hash = HashToken(rawToken);
        var token = await db.RefreshTokens.FirstOrDefaultAsync(rt => rt.TokenHash == hash);

        Assert.NotNull(token);
        Assert.NotNull(token!.RevokedAtUtc);
        Assert.Equal(expectedReason, token.RevocationReason);
    }

    private async Task AssertFamilyRevokedWithReason(string expectedReason, string rawToken)
    {
        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        var hash = HashToken(rawToken);
        var token = await db.RefreshTokens.FirstOrDefaultAsync(rt => rt.TokenHash == hash);
        Assert.NotNull(token);
        
        // Get the family ID
        var familyId = token!.FamilyId;
        
        var revokedCount = await db.RefreshTokens.CountAsync(rt =>
            rt.FamilyId == familyId && rt.RevokedAtUtc != null && rt.RevocationReason == expectedReason);

        Assert.True(revokedCount > 0, $"Expected at least one token in family {familyId} with reason {expectedReason}");
    }

    private async Task AssertNoFamilyRevocation(string rawToken)
    {
        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        var hash = HashToken(rawToken);
        var token = await db.RefreshTokens.FirstOrDefaultAsync(rt => rt.TokenHash == hash);
        Assert.NotNull(token);
        
        var familyId = token!.FamilyId;
        
        var reuseCount = await db.RefreshTokens.CountAsync(rt =>
            rt.FamilyId == familyId && rt.RevokedAtUtc != null && rt.RevocationReason == RefreshTokenRevocationReason.ReuseDetected);

        Assert.Equal(0, reuseCount);
    }

    private async Task ExpireTokenInDatabase(string rawToken)
    {
        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        var hash = HashToken(rawToken);
        var token = await db.RefreshTokens.FirstOrDefaultAsync(rt => rt.TokenHash == hash);
        if (token != null)
        {
            token.ExpiresAtUtc = DateTime.UtcNow.AddDays(-1);
            await db.SaveChangesAsync();
        }
    }

    private async Task DeactivateCustomer(string email)
    {
        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        var customer = await db.Customers.FirstOrDefaultAsync(c => c.Email == email);
        if (customer != null)
        {
            customer.IsActive = false;
            await db.SaveChangesAsync();
        }
    }

    private static string HashToken(string rawToken)
    {
        using var sha = System.Security.Cryptography.SHA256.Create();
        var hash = sha.ComputeHash(System.Text.Encoding.UTF8.GetBytes(rawToken));
        return Convert.ToHexString(hash).ToLowerInvariant();
    }
}