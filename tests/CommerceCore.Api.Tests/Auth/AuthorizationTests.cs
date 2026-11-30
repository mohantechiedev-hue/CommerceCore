using System.Net;
using System.Net.Http.Json;
using CommerceCore.Api.Dtos.Auth;
using CommerceCore.Api.Dtos.Categories;
using CommerceCore.Api.Dtos.Customers;
using CommerceCore.Api.Dtos.Products;
using CommerceCore.Api.Tests.Infrastructure;

namespace CommerceCore.Api.Tests.Auth;

/// <summary>
/// Verifies the admin-only and customer-only boundaries on existing modules.
/// </summary>
public class AuthorizationTests : IClassFixture<ApiFactory>
{
    private readonly ApiFactory _factory;
    private readonly HttpClient _guest;

    public AuthorizationTests(ApiFactory factory)
    {
        _factory = factory;
        _guest = factory.CreateClient();
    }

    // ========== Products ==========

    [Fact]
    public async Task Products_Post_AsGuest_ReturnsUnauthorized()
    {
        var response = await _guest.PostAsJsonAsync("/api/v1/products", new CreateProductRequest
        {
            Name = "Guest Product",
            Sku = UniqueSku(),
            Price = 9.99m,
            StockQuantity = 1,
            CategoryId = 1
        });

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task Products_Post_AsCustomer_ReturnsForbidden()
    {
        var customerClient = await CreateCustomerClientAsync();

        var response = await customerClient.PostAsJsonAsync("/api/v1/products", new CreateProductRequest
        {
            Name = "Customer Product",
            Sku = UniqueSku(),
            Price = 9.99m,
            StockQuantity = 1,
            CategoryId = 1
        });

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Fact]
    public async Task Products_Post_AsAdmin_ReturnsCreated()
    {
        var adminClient = AuthTestHelper.CreateAdminClient(_factory);
        var categoryId = await CreateCategoryAsync(adminClient);

        var response = await adminClient.PostAsJsonAsync("/api/v1/products", new CreateProductRequest
        {
            Name = "Admin Product",
            Sku = UniqueSku(),
            Price = 19.99m,
            StockQuantity = 5,
            CategoryId = categoryId
        });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
    }

    // ========== Categories ==========

    [Fact]
    public async Task Categories_Post_AsGuest_ReturnsUnauthorized()
    {
        var response = await _guest.PostAsJsonAsync("/api/v1/categories", new CreateCategoryRequest
        {
            Name = UniqueName("guest-category")
        });

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task Categories_Post_AsAdmin_ReturnsCreated()
    {
        var adminClient = AuthTestHelper.CreateAdminClient(_factory);

        var response = await adminClient.PostAsJsonAsync("/api/v1/categories", new CreateCategoryRequest
        {
            Name = UniqueName("admin-category")
        });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
    }

    // ========== Customers ==========

    [Fact]
    public async Task Customers_GetById_AsAdmin_ReturnsOk()
    {
        var adminClient = AuthTestHelper.CreateAdminClient(_factory);
        var created = await CreateCustomerAsync(adminClient);

        var response = await adminClient.GetAsync($"/api/v1/customers/{created.Id}");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    [Fact]
    public async Task Customers_GetById_AsCustomer_ReturnsForbidden()
    {
        var adminClient = AuthTestHelper.CreateAdminClient(_factory);
        var created = await CreateCustomerAsync(adminClient);
        var customerClient = await CreateCustomerClientAsync();

        var response = await customerClient.GetAsync($"/api/v1/customers/{created.Id}");

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Fact]
    public async Task PublicCatalogue_Reads_AllowedWithoutToken()
    {
        var products = await _guest.GetAsync("/api/v1/products");
        var categories = await _guest.GetAsync("/api/v1/categories");

        Assert.Equal(HttpStatusCode.OK, products.StatusCode);
        Assert.Equal(HttpStatusCode.OK, categories.StatusCode);
    }

    // ========== Helpers ==========

    private async Task<HttpClient> CreateCustomerClientAsync()
    {
        var auth = await AuthTestHelper.RegisterAsync(
            _guest,
            AuthTestHelper.UniqueEmail("customer"),
            AuthTestHelper.CustomerPassword);

        return _factory.CreateClientWithToken(auth.AccessToken);
    }

    private static async Task<int> CreateCategoryAsync(HttpClient adminClient)
    {
        var response = await adminClient.PostAsJsonAsync("/api/v1/categories", new CreateCategoryRequest
        {
            Name = UniqueName("category")
        });
        response.EnsureSuccessStatusCode();

        var category = await response.Content.ReadFromJsonAsync<CategoryResponse>();
        return category!.Id;
    }

    private static async Task<CustomerResponse> CreateCustomerAsync(HttpClient adminClient)
    {
        var response = await adminClient.PostAsJsonAsync("/api/v1/customers", new CreateCustomerRequest
        {
            Email = AuthTestHelper.UniqueEmail("admin-created"),
            FirstName = "Admin",
            LastName = "Created"
        });
        response.EnsureSuccessStatusCode();

        return (await response.Content.ReadFromJsonAsync<CustomerResponse>())!;
    }

    private static string UniqueSku() => $"SKU-{Guid.NewGuid():N}".ToUpperInvariant();

    private static string UniqueName(string prefix) => $"{prefix}-{Guid.NewGuid():N}";
}
