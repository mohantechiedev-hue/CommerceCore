using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using CommerceCore.Api.Data;
using CommerceCore.Api.Dtos.Auth;
using CommerceCore.Api.Models;
using CommerceCore.Api.Security;
using CommerceCore.Api.Services;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace CommerceCore.Api.Tests.Infrastructure;

/// <summary>
/// Helpers for tests that need an authenticated caller.
/// <para>
/// The admin helper seeds an admin directly in the test database and signs a
/// token with the app's own token service. That keeps the existing test
/// constructors synchronous and avoids depending on the login endpoint.
/// </para>
/// </summary>
public static class AuthTestHelper
{
    public const string AdminPassword = "AdminPassword12345";
    public const string CustomerPassword = "CustomerPassword12345";

    /// <summary>Creates an admin customer and returns a valid admin access token.</summary>
    public static string CreateAdminToken(ApiFactory factory)
    {
        return CreateAdminCredentials(factory).Token;
    }

    /// <summary>
    /// Creates an admin customer and returns both its id and a valid access
    /// token. Tests that need to act as a known admin (for example, the
    /// self-deactivation guard) use the id as well.
    /// </summary>
    public static (int AdminId, string Token) CreateAdminCredentials(ApiFactory factory)
    {
        using var scope = factory.Services.CreateScope();

        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var hasher = scope.ServiceProvider.GetRequiredService<IPasswordHasher<Customer>>();
        var tokenService = scope.ServiceProvider.GetRequiredService<IJwtTokenService>();

        var admin = new Customer
        {
            Email = UniqueEmail("admin"),
            FirstName = "Test",
            LastName = "Admin",
            IsActive = true,
            CreatedAtUtc = DateTime.UtcNow,
            Role = Roles.Admin
        };
        admin.PasswordHash = hasher.HashPassword(admin, AdminPassword);

        db.Customers.Add(admin);
        db.SaveChanges();

        return (admin.Id, tokenService.CreateAccessToken(admin).AccessToken);
    }

    /// <summary>Returns an HttpClient that sends requests as an admin.</summary>
    public static HttpClient CreateAdminClient(ApiFactory factory)
    {
        return factory.CreateClientWithToken(CreateAdminToken(factory));
    }

    /// <summary>Creates a customer and returns an HttpClient authenticated as that customer.</summary>
    /// <param name="seedDefaultAddress">
    /// When true (the default) a default address is stored for the customer, so
    /// order tests can check out without extra setup. Pass false to test the
    /// "no address" checkout path.
    /// </param>
    public static HttpClient CreateCustomerClient(
        ApiFactory factory,
        string email,
        string password = CustomerPassword,
        bool seedDefaultAddress = true)
    {
        using var scope = factory.Services.CreateScope();

        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var hasher = scope.ServiceProvider.GetRequiredService<IPasswordHasher<Customer>>();
        var tokenService = scope.ServiceProvider.GetRequiredService<IJwtTokenService>();

        var customer = new Customer
        {
            Email = email,
            FirstName = "Test",
            LastName = "Customer",
            IsActive = true,
            CreatedAtUtc = DateTime.UtcNow,
            Role = Roles.Customer
        };
        customer.PasswordHash = hasher.HashPassword(customer, password);

        db.Customers.Add(customer);
        db.SaveChanges();

        if (seedDefaultAddress)
        {
            db.Addresses.Add(new Address
            {
                CustomerId = customer.Id,
                Label = "Home",
                Street = "1 Test Street",
                City = "Bengaluru",
                State = "Karnataka",
                PostalCode = "560001",
                Country = "India",
                IsDefault = true,
                CreatedAtUtc = DateTime.UtcNow
            });
            db.SaveChanges();
        }

        var token = tokenService.CreateAccessToken(customer).AccessToken;
        return factory.CreateClientWithToken(token);
    }

    /// <summary>Returns an HttpClient with the given bearer token attached.</summary>
    public static HttpClient CreateClientWithToken(this ApiFactory factory, string token)
    {
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return client;
    }

    public static string UniqueEmail(string prefix) => $"{prefix}-{Guid.NewGuid():N}@test.com";

    /// <summary>Registers through the public endpoint and returns the auth result.</summary>
    public static async Task<AuthResponse> RegisterAsync(
        HttpClient client,
        string email,
        string password,
        string firstName = "Test",
        string lastName = "User")
    {
        var response = await client.PostAsJsonAsync("/api/v1/auth/register", new RegisterRequest
        {
            Email = email,
            Password = password,
            FirstName = firstName,
            LastName = lastName
        });

        response.EnsureSuccessStatusCode();

        return (await response.Content.ReadFromJsonAsync<AuthResponse>())!;
    }

    /// <summary>Logs in through the public endpoint, or returns null on 401.</summary>
    public static async Task<AuthResponse?> LoginAsync(
        HttpClient client,
        string email,
        string password)
    {
        var response = await client.PostAsJsonAsync("/api/v1/auth/login", new LoginRequest
        {
            Email = email,
            Password = password
        });

        if (response.StatusCode == HttpStatusCode.Unauthorized)
        {
            return null;
        }

        response.EnsureSuccessStatusCode();

        return await response.Content.ReadFromJsonAsync<AuthResponse>();
    }

    /// <summary>
    /// Creates an HttpClient for cookie-based tests using the factory's built-in client creation.
    /// </summary>
    public static HttpClient CreateCookieClient(ApiFactory factory)
    {
        // Use the factory's built-in CreateClient which properly configures the handler
        return factory.CreateClient();
    }

    /// <summary>
    /// Extracts the refresh cookie value from a response.
    /// </summary>
    public static string GetRefreshCookie(HttpResponseMessage response)
    {
        if (response.Headers.TryGetValues("Set-Cookie", out var cookieHeaders))
        {
            foreach (var cookieHeader in cookieHeaders)
            {
                if (cookieHeader.StartsWith("cc_refresh="))
                {
                    var parts = cookieHeader.Split(';')[0].Split('=');
                    if (parts.Length == 2)
                    {
                        return parts[1].Trim();
                    }
                }
            }
        }
        return string.Empty;
    }

    /// <summary>
    /// Adds a cookie to the request headers.
    /// </summary>
    public static void AddCookieHeader(HttpRequestMessage request, string name, string value)
    {
        if (!string.IsNullOrEmpty(value))
        {
            request.Headers.Add("Cookie", $"{name}={value}");
        }
    }

    /// <summary>
    /// Registers a customer and returns the auth result with the refresh cookie value.
    /// </summary>
    public static async Task<(AuthResponse Auth, string RefreshCookie)> RegisterWithCookieAsync(
        HttpClient client,
        string email,
        string password,
        string firstName = "Test",
        string lastName = "User")
    {
        var response = await client.PostAsJsonAsync("/api/v1/auth/register", new RegisterRequest
        {
            Email = email,
            Password = password,
            FirstName = firstName,
            LastName = lastName
        });

        response.EnsureSuccessStatusCode();
        var auth = (await response.Content.ReadFromJsonAsync<AuthResponse>())!;
        var cookie = GetRefreshCookie(response);
        return (auth, cookie);
    }

    /// <summary>
    /// Logs in a customer and returns the auth result with the refresh cookie value.
    /// </summary>
    public static async Task<(AuthResponse Auth, string RefreshCookie)> LoginWithCookieAsync(
        HttpClient client,
        string email,
        string password)
    {
        var response = await client.PostAsJsonAsync("/api/v1/auth/login", new LoginRequest
        {
            Email = email,
            Password = password
        });

        response.EnsureSuccessStatusCode();
        var auth = (await response.Content.ReadFromJsonAsync<AuthResponse>())!;
        var cookie = GetRefreshCookie(response);
        return (auth, cookie);
    }

    /// <summary>
    /// Calls the refresh endpoint with the cookie and CSRF header.
    /// </summary>
    public static async Task<(AuthResponse? Auth, string NewRefreshCookie)> RefreshAsync(HttpClient client, string refreshCookie)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, "/api/v1/auth/refresh");
        request.Headers.Add("X-CSRF-Protection", "1");
        AddCookieHeader(request, "cc_refresh", refreshCookie);
        var response = await client.SendAsync(request);

        if (response.StatusCode == HttpStatusCode.Unauthorized)
        {
            return (null, string.Empty);
        }

        response.EnsureSuccessStatusCode();
        var auth = await response.Content.ReadFromJsonAsync<AuthResponse>();
        var newCookie = GetRefreshCookie(response);
        return (auth, newCookie);
    }

    /// <summary>
    /// Calls the logout endpoint with the cookie and CSRF header.
    /// </summary>
    public static async Task<string> LogoutAsync(HttpClient client, string refreshCookie)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, "/api/v1/auth/logout");
        request.Headers.Add("X-CSRF-Protection", "1");
        AddCookieHeader(request, "cc_refresh", refreshCookie);
        var response = await client.SendAsync(request);
        response.EnsureSuccessStatusCode();
        return GetRefreshCookie(response); // Should be empty/cleared
    }
}
