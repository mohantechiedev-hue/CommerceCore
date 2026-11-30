using System.Net;
using System.Net.Http.Json;
using CommerceCore.Api.Dtos.Cart;
using CommerceCore.Api.Dtos.Categories;
using CommerceCore.Api.Dtos.Orders;
using CommerceCore.Api.Dtos.Products;
using CommerceCore.Api.Models;
using CommerceCore.Api.Services;
using CommerceCore.Api.Tests.Infrastructure;

namespace CommerceCore.Api.Tests.Orders;

/// <summary>
/// Authorization tests for the order endpoints.
/// Verifies that only authenticated customers can access their own orders,
/// and that admins have access to all orders and status updates.
/// </summary>
public class OrderAuthorizationTests : IClassFixture<ApiFactory>
{
    private readonly ApiFactory _factory;

    public OrderAuthorizationTests(ApiFactory factory)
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

    private async Task<OrderResponse> CreateOrderForClient(HttpClient client, int productId, int quantity = 1)
    {
        var cart = await client.GetFromJsonAsync<CartResponse>("/api/v1/cart/me");
        if (cart?.Items.All(item => item.ProductId != productId) != false)
        {
            await client.PostAsJsonAsync("/api/v1/cart/me/items", new AddCartItemRequest
            {
                ProductId = productId,
                Quantity = quantity
            });
        }

        var response = await client.PostAsJsonAsync("/api/v1/orders/me", new CreateOrderRequest());
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<OrderResponse>())!;
    }

    // ========== Authorization Tests ==========

    [Fact]
    public async Task CreateOrder_WithoutToken_ReturnsUnauthorized()
    {
        // Arrange - Anonymous client (no token)
        var client = _factory.CreateClient();
        var (adminClient, productId) = await SetupProductAsync();

        // Act
        var response = await client.PostAsJsonAsync("/api/v1/orders/me", new CreateOrderRequest());

        // Assert
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task CreateOrder_AsAdmin_ReturnsForbidden()
    {
        // Arrange
        var (adminClient, productId) = await SetupProductAsync();

        // Add item to admin's cart first (will fail, but we just need the endpoint)
        // Admin cannot access /me endpoints (CustomerOnly policy)
        var response = await adminClient.PostAsJsonAsync("/api/v1/orders/me", new CreateOrderRequest());

        // Assert - Admin gets 403 because order endpoints are CustomerOnly
        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Fact]
    public async Task GetMyOrders_AsCustomer_ReturnsOwnOrders()
    {
        // Arrange
        var email = UniqueEmail("custorders");
        var client = AuthTestHelper.CreateCustomerClient(_factory, email);
        var (adminClient, productId) = await SetupProductAsync();

        await CreateOrderForClient(client, productId);

        // Act
        var response = await client.GetAsync("/api/v1/orders/me");

        // Assert
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var paged = await response.Content.ReadFromJsonAsync<PagedResponse<OrderResponse>>();
        Assert.NotNull(paged);
        Assert.Single(paged!.Items);
    }

    [Fact]
    public async Task GetMyOrders_AsAnotherCustomer_ReturnsOwnOrders()
    {
        // Arrange - Create two customers
        var email1 = UniqueEmail("cust1");
        var email2 = UniqueEmail("cust2");
        var client1 = AuthTestHelper.CreateCustomerClient(_factory, email1);
        var client2 = AuthTestHelper.CreateCustomerClient(_factory, email2);
        var (adminClient, productId) = await SetupProductAsync();

        // Customer 1 creates an order
        await CreateOrderForClient(client1, productId);

        // Act - Customer 2 gets their orders
        var response2 = await client2.GetAsync("/api/v1/orders/me");

        // Assert - Customer 2 sees empty list (their own orders)
        Assert.Equal(HttpStatusCode.OK, response2.StatusCode);
        var paged2 = await response2.Content.ReadFromJsonAsync<PagedResponse<OrderResponse>>();
        Assert.Empty(paged2!.Items);

        // Act - Customer 1 gets their orders
        var response1 = await client1.GetAsync("/api/v1/orders/me");
        Assert.Equal(HttpStatusCode.OK, response1.StatusCode);
        var paged1 = await response1.Content.ReadFromJsonAsync<PagedResponse<OrderResponse>>();
        Assert.Single(paged1!.Items);
    }

    [Fact]
    public async Task GetMyOrderById_NotOwned_ReturnsNotFound()
    {
        // Arrange - Create two customers
        var email1 = UniqueEmail("cust1");
        var email2 = UniqueEmail("cust2");
        var client1 = AuthTestHelper.CreateCustomerClient(_factory, email1);
        var client2 = AuthTestHelper.CreateCustomerClient(_factory, email2);
        var (adminClient, productId) = await SetupProductAsync();

        // Customer 1 creates an order
        var order = await CreateOrderForClient(client1, productId);

        // Act - Customer 2 tries to access Customer 1's order
        var response = await client2.GetAsync($"/api/v1/orders/me/{order.Id}");

        // Assert - Returns 404 (not 403, prevents enumeration)
        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task Admin_GetAllOrders_AsAdmin_ReturnsAllOrders()
    {
        // Arrange
        var email = UniqueEmail("adminall");
        var client = AuthTestHelper.CreateCustomerClient(_factory, email);
        var adminClient = AuthTestHelper.CreateAdminClient(_factory);
        var (_, productId) = await SetupProductAsync();

        var order = await CreateOrderForClient(client, productId);

        // Act
        var response = await adminClient.GetAsync("/api/v1/orders/admin/orders");

        // Assert
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var paged = await response.Content.ReadFromJsonAsync<PagedResponse<OrderResponse>>();
        Assert.NotNull(paged);
        // Filter to our test customer's orders (other tests may have created orders)
        var ourOrders = paged!.Items.Where(o => o.CustomerId == order.CustomerId).ToList();
        Assert.Single(ourOrders);
    }

    [Fact]
    public async Task Admin_GetAllOrders_AsCustomer_ReturnsForbidden()
    {
        // Arrange
        var email = UniqueEmail("customeradmin");
        var client = AuthTestHelper.CreateCustomerClient(_factory, email);

        // Act
        var response = await client.GetAsync("/api/v1/orders/admin/orders");

        // Assert
        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Fact]
    public async Task Admin_UpdateStatus_AsCustomer_ReturnsForbidden()
    {
        // Arrange
        var email = UniqueEmail("custstatus");
        var client = AuthTestHelper.CreateCustomerClient(_factory, email);
        var (adminClient, productId) = await SetupProductAsync();

        var order = await CreateOrderForClient(client, productId);

        // Act - Customer tries to update status
        var response = await client.PutAsJsonAsync($"/api/v1/orders/admin/orders/{order.Id}/status",
            new UpdateOrderStatusRequest { Status = "Confirmed" });

        // Assert
        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Fact]
    public async Task Admin_UpdateStatus_AsAdmin_ReturnsOk()
    {
        // Arrange
        var email = UniqueEmail("adminstatus");
        var client = AuthTestHelper.CreateCustomerClient(_factory, email);
        var adminClient = AuthTestHelper.CreateAdminClient(_factory);
        var (_, productId) = await SetupProductAsync();

        var order = await CreateOrderForClient(client, productId);

        // Act - Admin updates status
        var response = await adminClient.PutAsJsonAsync($"/api/v1/orders/admin/orders/{order.Id}/status",
            new UpdateOrderStatusRequest { Status = "Confirmed" });

        // Assert
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var updated = await response.Content.ReadFromJsonAsync<OrderResponse>();
        Assert.Equal("Confirmed", updated!.Status);
    }
}