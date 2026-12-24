using System.Net;
using System.Net.Http.Json;
using CommerceCore.Api.Dtos.Cart;
using CommerceCore.Api.Dtos.Categories;
using CommerceCore.Api.Dtos.Customers.Addresses;
using CommerceCore.Api.Dtos.Orders;
using CommerceCore.Api.Dtos.Products;
using CommerceCore.Api.Services;
using CommerceCore.Api.Tests.Infrastructure;

namespace CommerceCore.Api.Tests.Orders;

/// <summary>
/// Tests for the shipping address snapshot added to checkout.
/// Each test creates its own customer and product, so tests are isolated.
/// </summary>
public class OrderShippingAddressTests : IClassFixture<ApiFactory>
{
    private readonly ApiFactory _factory;

    public OrderShippingAddressTests(ApiFactory factory)
    {
        _factory = factory;
    }

    private static string UniqueEmail(string prefix) => $"{prefix}-{Guid.NewGuid():N}@test.com".ToLowerInvariant();
    private static string UniqueSku(string prefix) => $"{prefix}-{Guid.NewGuid():N}".ToUpperInvariant();

    private async Task<int> CreateProductAsync(int stock = 100)
    {
        var adminClient = AuthTestHelper.CreateAdminClient(_factory);

        var categoryResponse = await adminClient.PostAsJsonAsync("/api/v1/categories", new CreateCategoryRequest
        {
            Name = "Address Test Category " + Guid.NewGuid().ToString("N")[..8],
            Description = "Test category"
        });
        categoryResponse.EnsureSuccessStatusCode();
        var category = await categoryResponse.Content.ReadFromJsonAsync<CategoryResponse>();

        var productResponse = await adminClient.PostAsJsonAsync("/api/v1/products", new CreateProductRequest
        {
            Name = "Address Test Product",
            Sku = UniqueSku("ADDR"),
            Price = 10.00m,
            StockQuantity = stock,
            CategoryId = category!.Id
        });
        productResponse.EnsureSuccessStatusCode();
        var product = await productResponse.Content.ReadFromJsonAsync<ProductResponse>();
        return product!.Id;
    }

    private static async Task AddToCartAsync(HttpClient client, int productId, int quantity = 1)
    {
        var response = await client.PostAsJsonAsync("/api/v1/cart/me/items", new AddCartItemRequest
        {
            ProductId = productId,
            Quantity = quantity
        });
        response.EnsureSuccessStatusCode();
    }

    private static async Task<OrderResponse> PlaceOrderAsync(HttpClient client, int? shippingAddressId = null)
    {
        var response = await client.PostAsJsonAsync("/api/v1/orders/me", new CreateOrderRequest
        {
            ShippingAddressId = shippingAddressId
        });
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<OrderResponse>())!;
    }

    private static async Task<AddressResponse> CreateAddressAsync(HttpClient client, string label, bool isDefault = false)
    {
        var response = await client.PostAsJsonAsync("/api/v1/customers/me/addresses", new CreateAddressRequest
        {
            Label = label,
            Street = $"{label} Street",
            City = "Mumbai",
            State = "Maharashtra",
            PostalCode = "400001",
            Country = "India",
            IsDefault = isDefault
        });
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<AddressResponse>())!;
    }

    private static async Task<List<AddressResponse>> GetAddressesAsync(HttpClient client)
    {
        var addresses = await client.GetFromJsonAsync<List<AddressResponse>>("/api/v1/customers/me/addresses");
        return addresses!;
    }

    // ========== Snapshot Selection Tests ==========

    [Fact]
    public async Task CreateOrder_WithOwnedAddress_StoresAndReturnsSnapshot()
    {
        // Arrange
        var productId = await CreateProductAsync();
        var client = AuthTestHelper.CreateCustomerClient(_factory, UniqueEmail("addr-owned"));
        var selected = await CreateAddressAsync(client, "Office");

        await AddToCartAsync(client, productId);

        // Act
        var order = await PlaceOrderAsync(client, selected.Id);

        // Assert
        Assert.NotNull(order.ShippingAddress);
        Assert.Equal("Office", order.ShippingAddress!.Label);
        Assert.Equal("Office Street", order.ShippingAddress.Street);
        Assert.Equal("Mumbai", order.ShippingAddress.City);
        Assert.Equal("Maharashtra", order.ShippingAddress.State);
        Assert.Equal("400001", order.ShippingAddress.PostalCode);
        Assert.Equal("India", order.ShippingAddress.Country);
    }

    [Fact]
    public async Task CreateOrder_WithoutAddressId_UsesDefaultAddress()
    {
        // Arrange - the seeded address is the default; add a second non-default one
        var productId = await CreateProductAsync();
        var client = AuthTestHelper.CreateCustomerClient(_factory, UniqueEmail("addr-default"));
        await CreateAddressAsync(client, "Office"); // first seeded "Home" stays default unless flagged

        await AddToCartAsync(client, productId);

        // Act
        var order = await PlaceOrderAsync(client);

        // Assert - the seeded default "Home" address was used
        Assert.NotNull(order.ShippingAddress);
        Assert.Equal("Home", order.ShippingAddress!.Label);
        Assert.Equal("1 Test Street", order.ShippingAddress.Street);
    }

    [Fact]
    public async Task CreateOrder_WithoutAddressId_UsesOnlyAddressWhenNotDefault()
    {
        // Arrange - unset the default flag on the customer's only address
        var productId = await CreateProductAsync();
        var client = AuthTestHelper.CreateCustomerClient(_factory, UniqueEmail("addr-only"));
        var only = (await GetAddressesAsync(client)).Single();

        var unsetResponse = await client.PutAsJsonAsync($"/api/v1/customers/me/addresses/{only.Id}", new UpdateAddressRequest
        {
            IsDefault = false
        });
        unsetResponse.EnsureSuccessStatusCode();

        await AddToCartAsync(client, productId);

        // Act
        var order = await PlaceOrderAsync(client);

        // Assert - the only address is still usable
        Assert.NotNull(order.ShippingAddress);
        Assert.Equal("Home", order.ShippingAddress!.Label);
    }

    [Fact]
    public async Task CreateOrder_NoAddress_ReturnsBadRequest()
    {
        // Arrange - customer intentionally created without an address
        var productId = await CreateProductAsync();
        var client = AuthTestHelper.CreateCustomerClient(
            _factory,
            UniqueEmail("addr-missing"),
            seedDefaultAddress: false);

        await AddToCartAsync(client, productId);

        // Act
        var response = await client.PostAsJsonAsync("/api/v1/orders/me", new CreateOrderRequest());

        // Assert
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<Dictionary<string, object>>();
        Assert.NotNull(problem);
        Assert.Contains("address", problem!["title"]!.ToString()!, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task CreateOrder_AnotherCustomersAddress_ReturnsBadRequestWithoutLeak()
    {
        // Arrange
        var productId = await CreateProductAsync();
        var owner = AuthTestHelper.CreateCustomerClient(_factory, UniqueEmail("addr-owner"));
        var other = AuthTestHelper.CreateCustomerClient(_factory, UniqueEmail("addr-other"));

        var ownerAddress = await CreateAddressAsync(owner, "Owner Home");
        await AddToCartAsync(other, productId);

        // Act - "other" tries to use the owner's address id
        var response = await other.PostAsJsonAsync("/api/v1/orders/me", new CreateOrderRequest
        {
            ShippingAddressId = ownerAddress.Id
        });

        // Assert
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);

        // No order was created for "other"
        var orders = await other.GetFromJsonAsync<PagedResponse<OrderResponse>>("/api/v1/orders/me");
        Assert.Empty(orders!.Items);

        // The owner's address data is not echoed back
        var body = await response.Content.ReadAsStringAsync();
        Assert.DoesNotContain(ownerAddress.Street, body);
        Assert.DoesNotContain(ownerAddress.Label, body);
    }

    [Fact]
    public async Task CreateOrder_AddressEditedAfterCheckout_SnapshotIsUnchanged()
    {
        // Arrange
        var productId = await CreateProductAsync();
        var client = AuthTestHelper.CreateCustomerClient(_factory, UniqueEmail("addr-edit"));
        var address = await CreateAddressAsync(client, "Original");

        await AddToCartAsync(client, productId);
        var order = await PlaceOrderAsync(client, address.Id);

        // Act - edit the saved address afterwards
        var editResponse = await client.PutAsJsonAsync($"/api/v1/customers/me/addresses/{address.Id}", new UpdateAddressRequest
        {
            Label = "Changed",
            Street = "99 Changed Street"
        });
        editResponse.EnsureSuccessStatusCode();

        var refreshed = await client.GetFromJsonAsync<OrderResponse>($"/api/v1/orders/me/{order.Id}");

        // Assert - the order keeps the checkout-time snapshot
        Assert.NotNull(refreshed!.ShippingAddress);
        Assert.Equal("Original", refreshed.ShippingAddress!.Label);
        Assert.Equal("Original Street", refreshed.ShippingAddress.Street);
    }

    [Fact]
    public async Task CreateOrder_AddressDeletedAfterCheckout_SnapshotIsUnchanged()
    {
        // Arrange
        var productId = await CreateProductAsync();
        var client = AuthTestHelper.CreateCustomerClient(_factory, UniqueEmail("addr-delete"));
        var address = await CreateAddressAsync(client, "Temporary");

        await AddToCartAsync(client, productId);
        var order = await PlaceOrderAsync(client, address.Id);

        // Act - delete the saved address afterwards
        var deleteResponse = await client.DeleteAsync($"/api/v1/customers/me/addresses/{address.Id}");
        Assert.Equal(HttpStatusCode.NoContent, deleteResponse.StatusCode);

        var refreshed = await client.GetFromJsonAsync<OrderResponse>($"/api/v1/orders/me/{order.Id}");

        // Assert - the order keeps the checkout-time snapshot
        Assert.NotNull(refreshed!.ShippingAddress);
        Assert.Equal("Temporary", refreshed.ShippingAddress!.Label);
        Assert.Equal("Temporary Street", refreshed.ShippingAddress.Street);
    }
}
