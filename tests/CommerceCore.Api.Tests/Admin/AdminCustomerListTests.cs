using System.Net;
using System.Net.Http.Json;
using CommerceCore.Api.Data;
using CommerceCore.Api.Dtos.Admin;
using CommerceCore.Api.Models;
using CommerceCore.Api.Security;
using CommerceCore.Api.Services;
using CommerceCore.Api.Tests.Infrastructure;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace CommerceCore.Api.Tests.Admin;

/// <summary>
/// Integration tests for the admin customer list endpoint.
/// </summary>
public class AdminCustomerListTests : IClassFixture<ApiFactory>
{
    private readonly ApiFactory _factory;

    public AdminCustomerListTests(ApiFactory factory)
    {
        _factory = factory;
    }

    [Fact]
    public async Task GetAll_Anonymous_Returns401()
    {
        var client = _factory.CreateClient();
        var response = await client.GetAsync("/api/v1/admin/customers");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task GetAll_CustomerToken_Returns403()
    {
        var client = AuthTestHelper.CreateCustomerClient(_factory, AuthTestHelper.UniqueEmail("cust"));
        var response = await client.GetAsync("/api/v1/admin/customers");

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Fact]
    public async Task GetAll_AdminToken_Returns200_WithPagedEnvelope()
    {
        var client = AuthTestHelper.CreateAdminClient(_factory);
        var response = await client.GetAsync("/api/v1/admin/customers");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);

        var result = await response.Content.ReadFromJsonAsync<PagedResponse<AdminCustomerListItemResponse>>();
        Assert.NotNull(result);
        Assert.NotNull(result!.Items);
        Assert.True(result.Page >= 1);
        Assert.True(result.PageSize >= 1);
        Assert.True(result.TotalCount >= 0);
    }

    [Fact]
    public async Task GetAll_PageAndPageSize_AreHonored()
    {
        // Seed some customers
        await SeedCustomers(5);

        var client = AuthTestHelper.CreateAdminClient(_factory);

        // Page 1, size 2
        var response1 = await client.GetAsync("/api/v1/admin/customers?page=1&pageSize=2");
        Assert.Equal(HttpStatusCode.OK, response1.StatusCode);
        var result1 = await response1.Content.ReadFromJsonAsync<PagedResponse<AdminCustomerListItemResponse>>();
        Assert.Equal(1, result1!.Page);
        Assert.Equal(2, result1.PageSize);
        Assert.Equal(2, result1.Items.Count);

        // Page 2, size 2
        var response2 = await client.GetAsync("/api/v1/admin/customers?page=2&pageSize=2");
        Assert.Equal(HttpStatusCode.OK, response2.StatusCode);
        var result2 = await response2.Content.ReadFromJsonAsync<PagedResponse<AdminCustomerListItemResponse>>();
        Assert.Equal(2, result2!.Page);
        Assert.Equal(2, result2.PageSize);
    }

    [Fact]
    public async Task GetAll_PageSize_ClampedAt100()
    {
        var client = AuthTestHelper.CreateAdminClient(_factory);
        var response = await client.GetAsync("/api/v1/admin/customers?pageSize=500");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);

        var result = await response.Content.ReadFromJsonAsync<PagedResponse<AdminCustomerListItemResponse>>();
        Assert.Equal(100, result!.PageSize); // Clamped to max 100
    }

    [Fact]
    public async Task GetAll_Search_MatchesEmailFirstNameLastName_CaseInsensitive()
    {
        await SeedCustomers(0); // Clear any existing

        var email = "SearchTest@example.com";
        await SeedCustomer(email, "John", "Doe", true);

        var client = AuthTestHelper.CreateAdminClient(_factory);

        // Search by email (case insensitive)
        var r1 = await client.GetAsync("/api/v1/admin/customers?search=SEARCHTEST");
        var result1 = await r1.Content.ReadFromJsonAsync<PagedResponse<AdminCustomerListItemResponse>>();
        Assert.Single(result1!.Items);

        // Search by first name
        var r2 = await client.GetAsync("/api/v1/admin/customers?search=john");
        var result2 = await r2.Content.ReadFromJsonAsync<PagedResponse<AdminCustomerListItemResponse>>();
        Assert.Single(result2!.Items);

        // Search by last name
        var r3 = await client.GetAsync("/api/v1/admin/customers?search=doe");
        var result3 = await r3.Content.ReadFromJsonAsync<PagedResponse<AdminCustomerListItemResponse>>();
        Assert.Single(result3!.Items);

        // Search by partial
        var r4 = await client.GetAsync("/api/v1/admin/customers?search=test");
        var result4 = await r4.Content.ReadFromJsonAsync<PagedResponse<AdminCustomerListItemResponse>>();
        Assert.Single(result4!.Items);
    }

    [Fact]
    public async Task GetAll_Search_DoesNotMatchPhone()
    {
        await SeedCustomers(0);
        await SeedCustomer("phone@test.com", "Phone", "User", true, phone: "555-1234");

        var client = AuthTestHelper.CreateAdminClient(_factory);

        var response = await client.GetAsync("/api/v1/admin/customers?search=555");
        var result = await response.Content.ReadFromJsonAsync<PagedResponse<AdminCustomerListItemResponse>>();
        Assert.Empty(result!.Items); // Phone is not searched
    }

    [Fact]
    public async Task GetAll_IsActiveTrue_ReturnsOnlyActive()
    {
        await SeedCustomers(0);
        await SeedCustomer("active@test.com", "Active", "User", true);
        await SeedCustomer("inactive@test.com", "Inactive", "User", false);

        var client = AuthTestHelper.CreateAdminClient(_factory);

        var response = await client.GetAsync("/api/v1/admin/customers?isActive=true");
        var result = await response.Content.ReadFromJsonAsync<PagedResponse<AdminCustomerListItemResponse>>();

        Assert.All(result!.Items, c => Assert.True(c.IsActive));
        Assert.DoesNotContain(result.Items, c => c.Email == "inactive@test.com");
    }

    [Fact]
    public async Task GetAll_IsActiveFalse_ReturnsOnlyInactive()
    {
        await SeedCustomers(0);
        await SeedCustomer("active@test.com", "Active", "User", true);
        await SeedCustomer("inactive@test.com", "Inactive", "User", false);

        var client = AuthTestHelper.CreateAdminClient(_factory);

        var response = await client.GetAsync("/api/v1/admin/customers?isActive=false");
        var result = await response.Content.ReadFromJsonAsync<PagedResponse<AdminCustomerListItemResponse>>();

        Assert.All(result!.Items, c => Assert.False(c.IsActive));
        Assert.DoesNotContain(result.Items, c => c.Email == "active@test.com");
    }

    [Fact]
    public async Task GetAll_NoIsActiveFilter_ReturnsBoth()
    {
        await SeedCustomers(0);
        await SeedCustomer("active@test.com", "Active", "User", true);
        await SeedCustomer("inactive@test.com", "Inactive", "User", false);

        var client = AuthTestHelper.CreateAdminClient(_factory);

        var response = await client.GetAsync("/api/v1/admin/customers");
        var result = await response.Content.ReadFromJsonAsync<PagedResponse<AdminCustomerListItemResponse>>();

        Assert.Contains(result!.Items, c => c.Email == "active@test.com");
        Assert.Contains(result.Items, c => c.Email == "inactive@test.com");
    }

    [Fact]
    public async Task GetAll_Response_ContainsNoSensitiveFields()
    {
        await SeedCustomers(0);
        await SeedCustomer("sensitive@test.com", "Sensitive", "User", true);

        var client = AuthTestHelper.CreateAdminClient(_factory);
        var response = await client.GetAsync("/api/v1/admin/customers");

        var json = await response.Content.ReadAsStringAsync();
        Assert.DoesNotContain("password", json, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("hash", json, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("address", json, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task GetAll_EmptyResult_ReturnsEmptyArray()
    {
        await SeedCustomers(0);

        var client = AuthTestHelper.CreateAdminClient(_factory);
        var response = await client.GetAsync("/api/v1/admin/customers");

        var result = await response.Content.ReadFromJsonAsync<PagedResponse<AdminCustomerListItemResponse>>();
        Assert.Empty(result!.Items);
        Assert.Equal(0, result.TotalCount);
        Assert.Equal(0, result.TotalPages);
    }

    // ========== Private helpers ==========

    private async Task SeedCustomers(int count)
    {
        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var hasher = scope.ServiceProvider.GetRequiredService<IPasswordHasher<Customer>>();

        // Clear existing test customers (including admin test users)
        var testCustomers = await db.Customers
            .Where(c => c.Email.EndsWith("@test.com"))
            .ToListAsync();

        if (testCustomers.Count > 0)
        {
            db.Customers.RemoveRange(testCustomers);
            await db.SaveChangesAsync();
        }

        for (int i = 0; i < count; i++)
        {
            var customer = new Customer
            {
                Email = $"customer{i}@test.com",
                FirstName = $"Customer{i}",
                LastName = "Test",
                IsActive = true,
                CreatedAtUtc = DateTime.UtcNow.AddMinutes(-i),
                Role = Roles.Customer
            };
            customer.PasswordHash = hasher.HashPassword(customer, "Password12345");
            db.Customers.Add(customer);
        }

        await db.SaveChangesAsync();
    }

    private async Task SeedCustomer(string email, string firstName, string lastName, bool isActive, string? phone = null)
    {
        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var hasher = scope.ServiceProvider.GetRequiredService<IPasswordHasher<Customer>>();

        var customer = new Customer
        {
            Email = email,
            FirstName = firstName,
            LastName = lastName,
            Phone = phone,
            IsActive = isActive,
            CreatedAtUtc = DateTime.UtcNow,
            Role = Roles.Customer
        };
        customer.PasswordHash = hasher.HashPassword(customer, "Password12345");
        db.Customers.Add(customer);
        await db.SaveChangesAsync();
    }
}