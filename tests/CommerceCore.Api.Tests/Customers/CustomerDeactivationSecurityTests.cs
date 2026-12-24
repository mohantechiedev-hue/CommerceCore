using System.Net;
using System.Net.Http.Json;
using CommerceCore.Api.Data;
using CommerceCore.Api.Dtos.Customers;
using CommerceCore.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace CommerceCore.Api.Tests.Customers;

/// <summary>
/// Security tests for administrative customer deactivation.
/// <para>
/// Rule: an admin may deactivate an eligible customer, but never itself and
/// never another admin. These tests use their own isolated database and
/// uniquely named accounts, so they can run with the rest of the suite.
/// </para>
/// </summary>
public class CustomerDeactivationSecurityTests : IClassFixture<ApiFactory>
{
    private readonly ApiFactory _factory;

    public CustomerDeactivationSecurityTests(ApiFactory factory)
    {
        _factory = factory;
    }

    [Fact]
    public async Task Admin_DeactivatingSelf_ReturnsForbidden_AndAccountStaysActive()
    {
        var (adminId, token) = AuthTestHelper.CreateAdminCredentials(_factory);
        var client = _factory.CreateClientWithToken(token);

        var response = await client.DeleteAsync($"/api/v1/customers/{adminId}");

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        Assert.True(await IsActiveAsync(adminId));
    }

    [Fact]
    public async Task Admin_DeactivatingAnotherAdmin_ReturnsForbidden_AndTargetStaysActive()
    {
        var (_, callerToken) = AuthTestHelper.CreateAdminCredentials(_factory);
        var (targetAdminId, _) = AuthTestHelper.CreateAdminCredentials(_factory);
        var client = _factory.CreateClientWithToken(callerToken);

        var response = await client.DeleteAsync($"/api/v1/customers/{targetAdminId}");

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        Assert.True(await IsActiveAsync(targetAdminId));
    }

    [Fact]
    public async Task Admin_DeactivatingCustomer_ReturnsNoContent_AndDeactivates()
    {
        var client = AuthTestHelper.CreateAdminClient(_factory);
        var customer = await CreateCustomerAsync(client);

        var response = await client.DeleteAsync($"/api/v1/customers/{customer.Id}");

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.False(await IsActiveAsync(customer.Id));

        var getResponse = await client.GetAsync($"/api/v1/customers/{customer.Id}");
        Assert.Equal(HttpStatusCode.NotFound, getResponse.StatusCode);
    }

    [Fact]
    public async Task Customer_DeactivatingCustomer_ReturnsForbidden_AndTargetStaysActive()
    {
        var adminClient = AuthTestHelper.CreateAdminClient(_factory);
        var target = await CreateCustomerAsync(adminClient);

        var customerClient = AuthTestHelper.CreateCustomerClient(
            _factory,
            AuthTestHelper.UniqueEmail("caller"));

        var response = await customerClient.DeleteAsync($"/api/v1/customers/{target.Id}");

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        Assert.True(await IsActiveAsync(target.Id));
    }

    [Fact]
    public async Task Anonymous_DeactivatingCustomer_ReturnsUnauthorized()
    {
        var client = _factory.CreateClient();

        var response = await client.DeleteAsync("/api/v1/customers/1");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task Admin_DeactivatingMissingCustomer_ReturnsNotFound()
    {
        var client = AuthTestHelper.CreateAdminClient(_factory);

        var response = await client.DeleteAsync("/api/v1/customers/999999");

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    // ========== Private helpers ==========

    private static async Task<CustomerResponse> CreateCustomerAsync(HttpClient adminClient)
    {
        var response = await adminClient.PostAsJsonAsync("/api/v1/customers", new CreateCustomerRequest
        {
            Email = AuthTestHelper.UniqueEmail("deactivate-target"),
            FirstName = "Target",
            LastName = "Customer"
        });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);

        var created = await response.Content.ReadFromJsonAsync<CustomerResponse>();
        Assert.NotNull(created);
        return created!;
    }

    /// <summary>
    /// Reads the stored flag directly, so assertions do not depend on the
    /// active-only read endpoints hiding an inactive account.
    /// </summary>
    private async Task<bool> IsActiveAsync(int customerId)
    {
        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        return await db.Customers
            .Where(c => c.Id == customerId)
            .Select(c => c.IsActive)
            .SingleAsync();
    }
}
