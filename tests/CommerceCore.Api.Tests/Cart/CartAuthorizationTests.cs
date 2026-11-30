using System.Net;
using System.Net.Http.Json;
using CommerceCore.Api.Dtos.Cart;
using CommerceCore.Api.Dtos.Categories;
using CommerceCore.Api.Dtos.Products;
using CommerceCore.Api.Tests.Infrastructure;

namespace CommerceCore.Api.Tests.Cart;

/// <summary>
/// Authorization tests for the cart endpoints.
/// Verifies that only authenticated customers can access their own carts,
/// and that admins are excluded from customer-facing endpoints.
/// </summary>
public class CartAuthorizationTests : IClassFixture<ApiFactory>
{
    private readonly ApiFactory _factory;

    public CartAuthorizationTests(ApiFactory factory)
    {
        _factory = factory;
    }

    private static string UniqueEmail(string prefix) => $"{prefix}-{Guid.NewGuid():N}@test.com".ToLowerInvariant();
    private static string UniqueSku(string prefix) => $"{prefix}-{Guid.NewGuid():N}".ToUpperInvariant();

    private async Task<(HttpClient adminClient, int productId)> SetupProductAsync()
    {
        var adminClient = AuthTestHelper.CreateAdminClient(_factory);
        var categoryResponse = await adminClient.PostAsJsonAsync("/api/v1/categories", new CreateCategoryRequest
        {
            Name = "Auth Test Category " + Guid.NewGuid().ToString("N")[..8],
            Description = "Test category"
        });
        categoryResponse.EnsureSuccessStatusCode();
        var category = await categoryResponse.Content.ReadFromJsonAsync<CategoryResponse>();

        var productResponse = await adminClient.PostAsJsonAsync("/api/v1/products", new CreateProductRequest
        {
            Name = "Auth Test Product",
            Sku = UniqueSku("AUTH"),
            Price = 25.00m,
            StockQuantity = 100,
            CategoryId = category!.Id
        });
        productResponse.EnsureSuccessStatusCode();
        var product = await productResponse.Content.ReadFromJsonAsync<ProductResponse>();

        return (adminClient, product!.Id);
    }

    // ========== Authorization Tests ==========

    [Fact]
    public async Task GetCart_WithoutToken_ReturnsUnauthorized()
    {
        // Arrange - Anonymous client (no token)
        var client = _factory.CreateClient();

        // Act
        var response = await client.GetAsync("/api/v1/cart/me");

        // Assert
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task GetCart_AsCustomer_ReturnsOwnCart()
    {
        // Arrange
        var email = UniqueEmail("custcart");
        var client = AuthTestHelper.CreateCustomerClient(_factory, email);

        // Act
        var response = await client.GetAsync("/api/v1/cart/me");

        // Assert
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var cart = await response.Content.ReadFromJsonAsync<CartResponse>();
        Assert.NotNull(cart);
    }

    [Fact]
    public async Task GetCart_AsAnotherCustomer_ReturnsOwnCart()
    {
        // Arrange - Create two customers
        var email1 = UniqueEmail("cust1");
        var email2 = UniqueEmail("cust2");
        var client1 = AuthTestHelper.CreateCustomerClient(_factory, email1);
        var client2 = AuthTestHelper.CreateCustomerClient(_factory, email2);

        // Act - Customer 1 gets their cart
        var response1 = await client1.GetAsync("/api/v1/cart/me");
        Assert.Equal(HttpStatusCode.OK, response1.StatusCode);
        var cart1 = await response1.Content.ReadFromJsonAsync<CartResponse>();

        // Act - Customer 2 gets their cart
        var response2 = await client2.GetAsync("/api/v1/cart/me");
        Assert.Equal(HttpStatusCode.OK, response2.StatusCode);
        var cart2 = await response2.Content.ReadFromJsonAsync<CartResponse>();

        // Assert - They have different cart IDs
        Assert.NotEqual(cart1!.Id, cart2!.Id);
    }

    [Fact]
    public async Task AddItem_AsAdmin_ReturnsForbidden()
    {
        // Arrange
        var (adminClient, productId) = await SetupProductAsync();

        // Act
        var response = await adminClient.PostAsJsonAsync("/api/v1/cart/me/items", new AddCartItemRequest
        {
            ProductId = productId,
            Quantity = 1
        });

        // Assert - Admin gets 403 because cart endpoints are CustomerOnly
        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Fact]
    public async Task GetCart_AsCustomerAfterLogin_UsesTokenIdentity()
    {
        // Arrange - Register and login as a customer
        var email = UniqueEmail("login");
        var password = AuthTestHelper.CustomerPassword;
        var anonClient = _factory.CreateClient();

        var registerResponse = await anonClient.PostAsJsonAsync("/api/v1/auth/register", new CommerceCore.Api.Dtos.Auth.RegisterRequest
        {
            Email = email,
            Password = password,
            FirstName = "Test",
            LastName = "User"
        });
        Assert.Equal(HttpStatusCode.Created, registerResponse.StatusCode);
        var auth = await registerResponse.Content.ReadFromJsonAsync<CommerceCore.Api.Dtos.Auth.AuthResponse>();

        // Use the token from registration
        var client = _factory.CreateClient();
        client.DefaultRequestHeaders.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", auth!.AccessToken);

        // Act
        var response = await client.GetAsync("/api/v1/cart/me");

        // Assert
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var cart = await response.Content.ReadFromJsonAsync<CartResponse>();
        Assert.NotNull(cart);
    }

    [Fact]
    public async Task UpdateItem_AsAdmin_ReturnsForbidden()
    {
        // Arrange
        var (adminClient, productId) = await SetupProductAsync();

        // First create a customer and add an item as that customer
        var email = UniqueEmail("updadmin");
        var customerClient = AuthTestHelper.CreateCustomerClient(_factory, email);
        var addResponse = await customerClient.PostAsJsonAsync("/api/v1/cart/me/items", new AddCartItemRequest
        {
            ProductId = productId,
            Quantity = 1
        });
        var item = await addResponse.Content.ReadFromJsonAsync<CartItemResponse>();

        // Now try to update as admin
        var response = await adminClient.PutAsJsonAsync($"/api/v1/cart/me/items/{item!.Id}", new UpdateCartItemRequest
        {
            Quantity = 5
        });

        // Assert
        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Fact]
    public async Task DeleteItem_AsAdmin_ReturnsForbidden()
    {
        // Arrange
        var (adminClient, productId) = await SetupProductAsync();

        var email = UniqueEmail("deladmin");
        var customerClient = AuthTestHelper.CreateCustomerClient(_factory, email);
        var addResponse = await customerClient.PostAsJsonAsync("/api/v1/cart/me/items", new AddCartItemRequest
        {
            ProductId = productId,
            Quantity = 1
        });
        var item = await addResponse.Content.ReadFromJsonAsync<CartItemResponse>();

        // Act - Admin tries to delete
        var response = await adminClient.DeleteAsync($"/api/v1/cart/me/items/{item!.Id}");

        // Assert
        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Fact]
    public async Task ClearCart_AsAdmin_ReturnsForbidden()
    {
        // Arrange
        var (adminClient, productId) = await SetupProductAsync();

        var email = UniqueEmail("clearadmin");
        var customerClient = AuthTestHelper.CreateCustomerClient(_factory, email);
        await customerClient.PostAsJsonAsync("/api/v1/cart/me/items", new AddCartItemRequest
        {
            ProductId = productId,
            Quantity = 1
        });

        // Act - Admin tries to clear
        var response = await adminClient.DeleteAsync("/api/v1/cart/me/items");

        // Assert
        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }
}