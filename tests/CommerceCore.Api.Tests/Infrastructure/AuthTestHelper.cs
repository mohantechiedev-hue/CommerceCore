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

        return tokenService.CreateAccessToken(admin).AccessToken;
    }

    /// <summary>Returns an HttpClient that sends requests as an admin.</summary>
    public static HttpClient CreateAdminClient(ApiFactory factory)
    {
        return factory.CreateClientWithToken(CreateAdminToken(factory));
    }

    /// <summary>Creates a customer and returns an HttpClient authenticated as that customer.</summary>
    public static HttpClient CreateCustomerClient(ApiFactory factory, string email, string password = CustomerPassword)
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
}
