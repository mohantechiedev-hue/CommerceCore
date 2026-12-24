using System.Net;
using System.Net.Http.Json;
using CommerceCore.Api.Data;
using CommerceCore.Api.Dtos.Auth;
using CommerceCore.Api.Dtos.Categories;
using CommerceCore.Api.Dtos.Customers;
using CommerceCore.Api.Dtos.Products;
using CommerceCore.Api.Models;
using CommerceCore.Api.Security;
using CommerceCore.Api.Services;
using CommerceCore.Api.Tests.Infrastructure;
using Microsoft.Extensions.DependencyInjection;

namespace CommerceCore.Api.Tests.Admin;

/// <summary>
/// Integration tests for account activation, admin-inclusive account details,
/// and the admin product listing with active/inactive filtering.
/// </summary>
public class AdminActivationAndProductListingTests : IClassFixture<ApiFactory>
{
    private readonly ApiFactory _factory;

    public AdminActivationAndProductListingTests(ApiFactory factory)
    {
        _factory = factory;
    }

    // ========== Customer activation ==========

    [Fact]
    public async Task Customer_Deactivated_IsHiddenFromPublicDetails_ButVisibleToAdmin_AndCanBeReactivated()
    {
        var adminClient = AuthTestHelper.CreateAdminClient(_factory);
        var email = AuthTestHelper.UniqueEmail("reactivate-customer");
        var password = AuthTestHelper.CustomerPassword;

        var registerResponse = await _factory.CreateClient().PostAsJsonAsync("/api/v1/auth/register", new RegisterRequest
        {
            Email = email,
            Password = password,
            FirstName = "Reactivate",
            LastName = "Customer"
        });
        Assert.Equal(HttpStatusCode.Created, registerResponse.StatusCode);
        var registered = await registerResponse.Content.ReadFromJsonAsync<AuthResponse>();
        Assert.NotNull(registered);
        var customerId = registered!.Customer.Id;

        // Deactivate (soft delete).
        var deleteResponse = await adminClient.DeleteAsync($"/api/v1/customers/{customerId}");
        Assert.Equal(HttpStatusCode.NoContent, deleteResponse.StatusCode);

        // Existing active-only public read keeps returning 404.
        var publicGet = await adminClient.GetAsync($"/api/v1/customers/{customerId}");
        Assert.Equal(HttpStatusCode.NotFound, publicGet.StatusCode);

        // Admin lookup returns the inactive account so the UI can show it.
        var adminGet = await adminClient.GetAsync($"/api/v1/admin/customers/{customerId}");
        Assert.Equal(HttpStatusCode.OK, adminGet.StatusCode);
        var inactive = await adminGet.Content.ReadFromJsonAsync<CustomerResponse>();
        Assert.NotNull(inactive);
        Assert.False(inactive!.IsActive);
        Assert.Equal(email, inactive.Email);

        // Deactivated accounts cannot sign in.
        var loginWhileInactive = await AuthTestHelper.LoginAsync(_factory.CreateClient(), email, password);
        Assert.Null(loginWhileInactive);

        // Reactivate.
        var activateResponse = await adminClient.PostAsync($"/api/v1/admin/customers/{customerId}/activate", null);
        Assert.Equal(HttpStatusCode.OK, activateResponse.StatusCode);
        var activated = await activateResponse.Content.ReadFromJsonAsync<CustomerResponse>();
        Assert.NotNull(activated);
        Assert.True(activated!.IsActive);

        // The customer can sign in again.
        var loginAfterActivate = await AuthTestHelper.LoginAsync(_factory.CreateClient(), email, password);
        Assert.NotNull(loginAfterActivate);
        Assert.Equal(email, loginAfterActivate!.Customer.Email);
    }

    [Fact]
    public async Task ActivateCustomer_RequiresAdmin()
    {
        var adminClient = AuthTestHelper.CreateAdminClient(_factory);
        var customer = await CreateCustomerAsync(adminClient);
        await adminClient.DeleteAsync($"/api/v1/customers/{customer.Id}");

        var anonymous = _factory.CreateClient();
        var anonymousResponse = await anonymous.PostAsync($"/api/v1/admin/customers/{customer.Id}/activate", null);
        Assert.Equal(HttpStatusCode.Unauthorized, anonymousResponse.StatusCode);

        var customerClient = AuthTestHelper.CreateCustomerClient(_factory, AuthTestHelper.UniqueEmail("caller"));
        var customerResponse = await customerClient.PostAsync($"/api/v1/admin/customers/{customer.Id}/activate", null);
        Assert.Equal(HttpStatusCode.Forbidden, customerResponse.StatusCode);

        var staffClient = _factory.CreateClientWithToken(CreateStaffToken(_factory));
        var staffResponse = await staffClient.PostAsync($"/api/v1/admin/customers/{customer.Id}/activate", null);
        Assert.Equal(HttpStatusCode.Forbidden, staffResponse.StatusCode);
    }

    [Fact]
    public async Task ActivateCustomer_UnknownOrStaffTarget_ReturnsNotFound()
    {
        var adminClient = AuthTestHelper.CreateAdminClient(_factory);

        var missing = await adminClient.PostAsync("/api/v1/admin/customers/999999/activate", null);
        Assert.Equal(HttpStatusCode.NotFound, missing.StatusCode);

        var email = AuthTestHelper.UniqueEmail("staff-target");
        var createStaff = await adminClient.PostAsJsonAsync("/api/v1/admin/customers/staff", new CreateCustomerRequest
        {
            Email = email,
            FirstName = "Staff",
            LastName = "Target"
        });
        Assert.Equal(HttpStatusCode.Created, createStaff.StatusCode);
        var staff = await createStaff.Content.ReadFromJsonAsync<CustomerResponse>();
        Assert.NotNull(staff);

        var wrongRoute = await adminClient.PostAsync($"/api/v1/admin/customers/{staff!.Id}/activate", null);
        Assert.Equal(HttpStatusCode.NotFound, wrongRoute.StatusCode);
    }

    [Fact]
    public async Task ActivateCustomer_WhenEmailWasReused_ReturnsConflict_AndStaysInactive()
    {
        var adminClient = AuthTestHelper.CreateAdminClient(_factory);
        var email = AuthTestHelper.UniqueEmail("reused-email");

        var originalResponse = await adminClient.PostAsJsonAsync("/api/v1/customers", new CreateCustomerRequest
        {
            Email = email,
            FirstName = "Original",
            LastName = "Owner"
        });
        Assert.Equal(HttpStatusCode.Created, originalResponse.StatusCode);
        var original = await originalResponse.Content.ReadFromJsonAsync<CustomerResponse>();
        Assert.NotNull(original);

        await adminClient.DeleteAsync($"/api/v1/customers/{original!.Id}");

        var replacementResponse = await adminClient.PostAsJsonAsync("/api/v1/customers", new CreateCustomerRequest
        {
            Email = email,
            FirstName = "New",
            LastName = "Owner"
        });
        Assert.Equal(HttpStatusCode.Created, replacementResponse.StatusCode);

        var conflict = await adminClient.PostAsync($"/api/v1/admin/customers/{original.Id}/activate", null);
        Assert.Equal(HttpStatusCode.Conflict, conflict.StatusCode);

        var details = await adminClient.GetFromJsonAsync<CustomerResponse>($"/api/v1/admin/customers/{original.Id}");
        Assert.NotNull(details);
        Assert.False(details!.IsActive);
    }

    // ========== Staff activation ==========

    [Fact]
    public async Task Staff_Deactivated_CanBeViewedByAdmin_AndReactivated()
    {
        var adminClient = AuthTestHelper.CreateAdminClient(_factory);
        var email = AuthTestHelper.UniqueEmail("staff-reactivate");

        var createResponse = await adminClient.PostAsJsonAsync("/api/v1/admin/customers/staff", new CreateCustomerRequest
        {
            Email = email,
            FirstName = "Staff",
            LastName = "Member"
        });
        Assert.Equal(HttpStatusCode.Created, createResponse.StatusCode);
        var staff = await createResponse.Content.ReadFromJsonAsync<CustomerResponse>();
        Assert.NotNull(staff);

        var deactivate = await adminClient.DeleteAsync($"/api/v1/admin/customers/staff/{staff!.Id}");
        Assert.Equal(HttpStatusCode.NoContent, deactivate.StatusCode);

        // Staff lookup and unified admin lookup both return inactive staff.
        var staffGet = await adminClient.GetAsync($"/api/v1/admin/customers/staff/{staff.Id}");
        Assert.Equal(HttpStatusCode.OK, staffGet.StatusCode);
        var inactiveStaff = await staffGet.Content.ReadFromJsonAsync<CustomerResponse>();
        Assert.False(inactiveStaff!.IsActive);

        var adminGet = await adminClient.GetAsync($"/api/v1/admin/customers/{staff.Id}");
        Assert.Equal(HttpStatusCode.OK, adminGet.StatusCode);
        var inactiveAccount = await adminGet.Content.ReadFromJsonAsync<CustomerResponse>();
        Assert.Equal(Roles.Staff, inactiveAccount!.Role);
        Assert.False(inactiveAccount.IsActive);

        // Reactivate.
        var activateResponse = await adminClient.PostAsync(
            $"/api/v1/admin/customers/staff/{staff.Id}/activate", null);
        Assert.Equal(HttpStatusCode.OK, activateResponse.StatusCode);
        var activated = await activateResponse.Content.ReadFromJsonAsync<CustomerResponse>();
        Assert.NotNull(activated);
        Assert.True(activated!.IsActive);

        // Repeated activation is harmless.
        var repeatResponse = await adminClient.PostAsync(
            $"/api/v1/admin/customers/staff/{staff.Id}/activate", null);
        Assert.Equal(HttpStatusCode.OK, repeatResponse.StatusCode);

        // Customer activate route does not activate staff accounts.
        var deactivateAgain = await adminClient.DeleteAsync($"/api/v1/admin/customers/staff/{staff.Id}");
        Assert.Equal(HttpStatusCode.NoContent, deactivateAgain.StatusCode);
        var wrongRoute = await adminClient.PostAsync($"/api/v1/admin/customers/{staff.Id}/activate", null);
        Assert.Equal(HttpStatusCode.NotFound, wrongRoute.StatusCode);
    }

    [Fact]
    public async Task Staff_CannotManageOrActivateAccounts()
    {
        var adminClient = AuthTestHelper.CreateAdminClient(_factory);
        var customer = await CreateCustomerAsync(adminClient);
        await adminClient.DeleteAsync($"/api/v1/customers/{customer.Id}");

        var staffClient = _factory.CreateClientWithToken(CreateStaffToken(_factory));

        Assert.Equal(
            HttpStatusCode.Forbidden,
            (await staffClient.GetAsync("/api/v1/admin/customers")).StatusCode);
        Assert.Equal(
            HttpStatusCode.Forbidden,
            (await staffClient.GetAsync($"/api/v1/admin/customers/{customer.Id}")).StatusCode);
        Assert.Equal(
            HttpStatusCode.Forbidden,
            (await staffClient.DeleteAsync($"/api/v1/customers/{customer.Id}")).StatusCode);
        Assert.Equal(
            HttpStatusCode.Forbidden,
            (await staffClient.PostAsync($"/api/v1/admin/customers/{customer.Id}/activate", null)).StatusCode);
        Assert.Equal(
            HttpStatusCode.Forbidden,
            (await staffClient.PostAsync("/api/v1/admin/customers/staff/1/activate", null)).StatusCode);
    }

    // ========== Admin product listing ==========

    [Fact]
    public async Task AdminProductList_ShowsInactiveProducts_WhilePublicListDoesNot()
    {
        var adminClient = AuthTestHelper.CreateAdminClient(_factory);
        var category = await CreateCategoryAsync(adminClient);
        var active = await CreateProductAsync(adminClient, category.Id, "AdminList Active");
        var inactive = await CreateProductAsync(adminClient, category.Id, "AdminList Inactive");

        var deactivate = await adminClient.DeleteAsync($"/api/v1/products/{inactive.Id}");
        Assert.Equal(HttpStatusCode.NoContent, deactivate.StatusCode);

        // Public list hides the inactive product.
        var publicList = await adminClient.GetFromJsonAsync<PagedResponse<ProductResponse>>(
            $"/api/v1/products?search=AdminList&pageSize=100");
        Assert.NotNull(publicList);
        Assert.Contains(publicList!.Items, p => p.Id == active.Id);
        Assert.DoesNotContain(publicList.Items, p => p.Id == inactive.Id);

        // Admin list without isActive shows both, including the inactive flag.
        var adminAll = await adminClient.GetFromJsonAsync<PagedResponse<ProductResponse>>(
            "/api/v1/products/admin?search=AdminList&pageSize=100");
        Assert.NotNull(adminAll);
        Assert.Contains(adminAll!.Items, p => p.Id == active.Id && p.IsActive);
        Assert.Contains(adminAll.Items, p => p.Id == inactive.Id && !p.IsActive);

        // isActive filter each way.
        var onlyActive = await adminClient.GetFromJsonAsync<PagedResponse<ProductResponse>>(
            "/api/v1/products/admin?search=AdminList&isActive=true&pageSize=100");
        Assert.All(onlyActive!.Items, p => Assert.True(p.IsActive));
        Assert.Contains(onlyActive.Items, p => p.Id == active.Id);
        Assert.DoesNotContain(onlyActive.Items, p => p.Id == inactive.Id);

        var onlyInactive = await adminClient.GetFromJsonAsync<PagedResponse<ProductResponse>>(
            "/api/v1/products/admin?search=AdminList&isActive=false&pageSize=100");
        Assert.All(onlyInactive!.Items, p => Assert.False(p.IsActive));
        Assert.Contains(onlyInactive.Items, p => p.Id == inactive.Id);
        Assert.DoesNotContain(onlyInactive.Items, p => p.Id == active.Id);

        // Reactivating puts the product back in the public list.
        var reactivate = await adminClient.PutAsync($"/api/v1/products/{inactive.Id}/reactivate", null);
        Assert.Equal(HttpStatusCode.OK, reactivate.StatusCode);

        var publicAfter = await adminClient.GetFromJsonAsync<PagedResponse<ProductResponse>>(
            $"/api/v1/products?search=AdminList&pageSize=100");
        Assert.Contains(publicAfter!.Items, p => p.Id == inactive.Id);
    }

    [Fact]
    public async Task AdminProductList_RequiresStaffOrAdmin()
    {
        var anonymous = _factory.CreateClient();
        Assert.Equal(
            HttpStatusCode.Unauthorized,
            (await anonymous.GetAsync("/api/v1/products/admin")).StatusCode);

        var customerClient = AuthTestHelper.CreateCustomerClient(_factory, AuthTestHelper.UniqueEmail("cust-products"));
        Assert.Equal(
            HttpStatusCode.Forbidden,
            (await customerClient.GetAsync("/api/v1/products/admin")).StatusCode);

        var staffClient = _factory.CreateClientWithToken(CreateStaffToken(_factory));
        Assert.Equal(
            HttpStatusCode.OK,
            (await staffClient.GetAsync("/api/v1/products/admin")).StatusCode);
    }

    // ========== Helpers ==========

    private static string CreateStaffToken(ApiFactory factory)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var tokenService = scope.ServiceProvider.GetRequiredService<IJwtTokenService>();

        var staff = new Customer
        {
            Email = AuthTestHelper.UniqueEmail("staff-caller"),
            FirstName = "Staff",
            LastName = "Caller",
            Role = Roles.Staff,
            IsActive = true,
            CreatedAtUtc = DateTime.UtcNow
        };

        db.Customers.Add(staff);
        db.SaveChanges();

        return tokenService.CreateAccessToken(staff).AccessToken;
    }

    private static async Task<CustomerResponse> CreateCustomerAsync(HttpClient adminClient)
    {
        var response = await adminClient.PostAsJsonAsync("/api/v1/customers", new CreateCustomerRequest
        {
            Email = AuthTestHelper.UniqueEmail("managed-customer"),
            FirstName = "Managed",
            LastName = "Customer"
        });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var created = await response.Content.ReadFromJsonAsync<CustomerResponse>();
        Assert.NotNull(created);
        return created!;
    }

    private static async Task<CategoryResponse> CreateCategoryAsync(HttpClient adminClient)
    {
        var response = await adminClient.PostAsJsonAsync("/api/v1/categories", new CreateCategoryRequest
        {
            Name = $"AdminListCategory-{Guid.NewGuid():N}"
        });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var created = await response.Content.ReadFromJsonAsync<CategoryResponse>();
        Assert.NotNull(created);
        return created!;
    }

    private static async Task<ProductResponse> CreateProductAsync(
        HttpClient adminClient,
        int categoryId,
        string namePrefix)
    {
        var response = await adminClient.PostAsJsonAsync("/api/v1/products", new CreateProductRequest
        {
            Sku = $"ADMINLIST-{Guid.NewGuid():N}".ToUpperInvariant(),
            Name = $"{namePrefix}-{Guid.NewGuid():N}",
            Price = 25m,
            StockQuantity = 5,
            CategoryId = categoryId
        });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var created = await response.Content.ReadFromJsonAsync<ProductResponse>();
        Assert.NotNull(created);
        return created!;
    }
}
