using System.Net;
using System.Net.Http.Json;
using CommerceCore.Api.Dtos.Cart;
using CommerceCore.Api.Dtos.Categories;
using CommerceCore.Api.Dtos.Products;
using CommerceCore.Api.Tests.Infrastructure;

namespace CommerceCore.Api.Tests.Cart;

/// <summary>
/// End-to-end tests for the cart endpoints.
/// Each test creates its own uniquely named data, so tests can share one database safely.
/// </summary>
public class CartEndpointsTests : IClassFixture<ApiFactory>
{
    private readonly ApiFactory _factory;

    public CartEndpointsTests(ApiFactory factory)
    {
        _factory = factory;
    }

    private static string UniqueEmail(string prefix) => $"{prefix}-{Guid.NewGuid():N}@test.com".ToLowerInvariant();
    private static string UniqueSku(string prefix) => $"{prefix}-{Guid.NewGuid():N}".ToUpperInvariant();

    // ========== Helper Methods ==========

    private async Task<(HttpClient client, ProductResponse product)> CreateProductAndClientAsync(
        string email,
        string sku,
        decimal price = 29.99m,
        int stock = 100,
        bool isActive = true)
    {
        var client = AuthTestHelper.CreateCustomerClient(_factory, email, AuthTestHelper.CustomerPassword);
        var adminClient = AuthTestHelper.CreateAdminClient(_factory);

        var productResponse = await adminClient.PostAsJsonAsync("/api/v1/products", new CreateProductRequest
        {
            Name = "Test Product",
            Description = "A test product",
            Sku = sku,
            Price = price,
            StockQuantity = stock,
            CategoryId = await GetOrCreateCategoryAsync(adminClient)
        });

        productResponse.EnsureSuccessStatusCode();
        var product = await productResponse.Content.ReadFromJsonAsync<ProductResponse>();

        if (!isActive)
        {
            var deactivateResponse = await adminClient.DeleteAsync($"/api/v1/products/{product!.Id}");
            deactivateResponse.EnsureSuccessStatusCode();
        }

        return (client, product!);
    }

    private async Task<int> GetOrCreateCategoryAsync(HttpClient adminClient)
    {
        var categoryResponse = await adminClient.PostAsJsonAsync("/api/v1/categories", new CreateCategoryRequest
        {
            Name = "Test Category " + Guid.NewGuid().ToString("N")[..8],
            Description = "Test category"
        });
        categoryResponse.EnsureSuccessStatusCode();
        var category = await categoryResponse.Content.ReadFromJsonAsync<CategoryResponse>();
        return category!.Id;
    }

    // ========== Cart Tests ==========

    [Fact]
    public async Task GetEmptyCart_ReturnsEmptyCart()
    {
        // Arrange
        var email = UniqueEmail("emptycart");
        var client = AuthTestHelper.CreateCustomerClient(_factory, email);

        // Act
        var response = await client.GetAsync("/api/v1/cart/me");

        // Assert
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var cart = await response.Content.ReadFromJsonAsync<CartResponse>();
        Assert.NotNull(cart);
        Assert.Equal(0, cart!.ItemCount);
        Assert.Equal(0, cart.UniqueItemCount);
        Assert.Equal(0, cart.Subtotal);
        Assert.Empty(cart.Items);
    }

    [Fact]
    public async Task AddItem_ValidProduct_ReturnsCreatedItem()
    {
        // Arrange
        var email = UniqueEmail("additem");
        var sku = UniqueSku("ADD");
        var (client, product) = await CreateProductAndClientAsync(email, sku, price: 19.99m, stock: 50);

        // Act
        var response = await client.PostAsJsonAsync("/api/v1/cart/me/items", new AddCartItemRequest
        {
            ProductId = product.Id,
            Quantity = 2
        });

        // Assert
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var item = await response.Content.ReadFromJsonAsync<CartItemResponse>();
        Assert.NotNull(item);
        Assert.Equal(product.Id, item!.ProductId);
        Assert.Equal(product.Name, item.ProductName);
        Assert.Equal(product.Sku, item.ProductSku);
        Assert.Equal(2, item.Quantity);
        Assert.Equal(product.Price, item.CurrentPrice);
        Assert.Equal(product.Price, item.UnitPrice); // Snapshot equals current price at time of add
        Assert.Equal(2 * product.Price, item.LineTotal);
    }

    [Fact]
    public async Task AddItem_SameProductTwice_IncrementsQuantity()
    {
        // Arrange
        var email = UniqueEmail("duplicate");
        var sku = UniqueSku("DUP");
        var (client, product) = await CreateProductAndClientAsync(email, sku, price: 15.00m, stock: 100);

        // Act - Add first time
        var response1 = await client.PostAsJsonAsync("/api/v1/cart/me/items", new AddCartItemRequest
        {
            ProductId = product.Id,
            Quantity = 3
        });
        Assert.Equal(HttpStatusCode.Created, response1.StatusCode);
        var item1 = await response1.Content.ReadFromJsonAsync<CartItemResponse>();

        // Act - Add same product again
        var response2 = await client.PostAsJsonAsync("/api/v1/cart/me/items", new AddCartItemRequest
        {
            ProductId = product.Id,
            Quantity = 2
        });
        Assert.Equal(HttpStatusCode.Created, response2.StatusCode);
        var item2 = await response2.Content.ReadFromJsonAsync<CartItemResponse>();

        // Assert - Quantity should be 5 (3 + 2), not a new item
        Assert.Equal(item1!.Id, item2!.Id);
        Assert.Equal(5, item2.Quantity);
        Assert.Equal(5 * product.Price, item2.LineTotal);
    }

    [Fact]
    public async Task AddItem_QuantityZeroOrNegative_ReturnsBadRequest()
    {
        // Arrange
        var email = UniqueEmail("badqty");
        var sku = UniqueSku("BAD");
        var (client, product) = await CreateProductAndClientAsync(email, sku);

        // Act - Zero quantity
        var responseZero = await client.PostAsJsonAsync("/api/v1/cart/me/items", new AddCartItemRequest
        {
            ProductId = product.Id,
            Quantity = 0
        });

        // Act - Negative quantity
        var responseNegative = await client.PostAsJsonAsync("/api/v1/cart/me/items", new AddCartItemRequest
        {
            ProductId = product.Id,
            Quantity = -1
        });

        // Assert
        Assert.Equal(HttpStatusCode.BadRequest, responseZero.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, responseNegative.StatusCode);
    }

    [Fact]
    public async Task AddItem_InactiveProduct_ReturnsBadRequest()
    {
        // Arrange
        var email = UniqueEmail("inactive");
        var sku = UniqueSku("INACTIVE");
        var (client, product) = await CreateProductAndClientAsync(email, sku, isActive: false);

        // Act
        var response = await client.PostAsJsonAsync("/api/v1/cart/me/items", new AddCartItemRequest
        {
            ProductId = product.Id,
            Quantity = 1
        });

        // Assert
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task AddItem_NonExistentProduct_ReturnsNotFound()
    {
        // Arrange
        var email = UniqueEmail("notfound");
        var client = AuthTestHelper.CreateCustomerClient(_factory, email);

        // Act
        var response = await client.PostAsJsonAsync("/api/v1/cart/me/items", new AddCartItemRequest
        {
            ProductId = 999999,
            Quantity = 1
        });

        // Assert
        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task AddItem_ExceedsStock_ReturnsConflict()
    {
        // Arrange
        var email = UniqueEmail("exceedstock");
        var sku = UniqueSku("EXCEED");
        var (client, product) = await CreateProductAndClientAsync(email, sku, stock: 5);

        // Act - Try to add 10 when only 5 in stock
        var response = await client.PostAsJsonAsync("/api/v1/cart/me/items", new AddCartItemRequest
        {
            ProductId = product.Id,
            Quantity = 10
        });

        // Assert
        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
    }

    [Fact]
    public async Task AddItem_ExistingProductExceedsStock_ReturnsConflict()
    {
        // Arrange
        var email = UniqueEmail("exceedstock2");
        var sku = UniqueSku("EXCEED2");
        var (client, product) = await CreateProductAndClientAsync(email, sku, stock: 5);

        // Add 3 first
        await client.PostAsJsonAsync("/api/v1/cart/me/items", new AddCartItemRequest
        {
            ProductId = product.Id,
            Quantity = 3
        });

        // Try to add 3 more (total would be 6, but stock is 5)
        var response = await client.PostAsJsonAsync("/api/v1/cart/me/items", new AddCartItemRequest
        {
            ProductId = product.Id,
            Quantity = 3
        });

        // Assert
        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
    }

    [Fact]
    public async Task UpdateItem_ValidQuantity_ReturnsUpdatedItem()
    {
        // Arrange
        var email = UniqueEmail("update");
        var sku = UniqueSku("UPDATE");
        var (client, product) = await CreateProductAndClientAsync(email, sku, price: 25.00m, stock: 50);

        var addResponse = await client.PostAsJsonAsync("/api/v1/cart/me/items", new AddCartItemRequest
        {
            ProductId = product.Id,
            Quantity = 2
        });
        var item = await addResponse.Content.ReadFromJsonAsync<CartItemResponse>();

        // Act - Update quantity to 5
        var response = await client.PutAsJsonAsync($"/api/v1/cart/me/items/{item!.Id}", new UpdateCartItemRequest
        {
            Quantity = 5
        });

        // Assert
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var updated = await response.Content.ReadFromJsonAsync<CartItemResponse>();
        Assert.NotNull(updated);
        Assert.Equal(5, updated!.Quantity);
        Assert.Equal(5 * product.Price, updated.LineTotal);
    }

    [Fact]
    public async Task UpdateItem_ExceedsStock_ReturnsConflict()
    {
        // Arrange
        var email = UniqueEmail("updatestock");
        var sku = UniqueSku("UPDSTK");
        var (client, product) = await CreateProductAndClientAsync(email, sku, stock: 5);

        var addResponse = await client.PostAsJsonAsync("/api/v1/cart/me/items", new AddCartItemRequest
        {
            ProductId = product.Id,
            Quantity = 2
        });
        var item = await addResponse.Content.ReadFromJsonAsync<CartItemResponse>();

        // Act - Try to update to 10 (exceeds stock of 5)
        var response = await client.PutAsJsonAsync($"/api/v1/cart/me/items/{item!.Id}", new UpdateCartItemRequest
        {
            Quantity = 10
        });

        // Assert
        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
    }

    [Fact]
    public async Task UpdateItem_ZeroOrNegativeQuantity_ReturnsBadRequest()
    {
        // Arrange
        var email = UniqueEmail("updatebad");
        var sku = UniqueSku("UPDBAD");
        var (client, product) = await CreateProductAndClientAsync(email, sku);

        var addResponse = await client.PostAsJsonAsync("/api/v1/cart/me/items", new AddCartItemRequest
        {
            ProductId = product.Id,
            Quantity = 2
        });
        var item = await addResponse.Content.ReadFromJsonAsync<CartItemResponse>();

        // Act - Zero quantity
        var responseZero = await client.PutAsJsonAsync($"/api/v1/cart/me/items/{item!.Id}", new UpdateCartItemRequest
        {
            Quantity = 0
        });

        // Act - Negative quantity
        var responseNegative = await client.PutAsJsonAsync($"/api/v1/cart/me/items/{item!.Id}", new UpdateCartItemRequest
        {
            Quantity = -1
        });

        // Assert
        Assert.Equal(HttpStatusCode.BadRequest, responseZero.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, responseNegative.StatusCode);
    }

    [Fact]
    public async Task RemoveItem_ExistingItem_ReturnsNoContent()
    {
        // Arrange
        var email = UniqueEmail("remove");
        var sku = UniqueSku("REMOVE");
        var (client, product) = await CreateProductAndClientAsync(email, sku);

        var addResponse = await client.PostAsJsonAsync("/api/v1/cart/me/items", new AddCartItemRequest
        {
            ProductId = product.Id,
            Quantity = 1
        });
        var item = await addResponse.Content.ReadFromJsonAsync<CartItemResponse>();

        // Act
        var response = await client.DeleteAsync($"/api/v1/cart/me/items/{item!.Id}");

        // Assert
        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);

        // Verify item is gone
        var cart = await client.GetFromJsonAsync<CartResponse>("/api/v1/cart/me");
        Assert.Empty(cart!.Items);
    }

    [Fact]
    public async Task RemoveItem_NonExistentItem_ReturnsNotFound()
    {
        // Arrange
        var email = UniqueEmail("remove404");
        var client = AuthTestHelper.CreateCustomerClient(_factory, email);

        // Act
        var response = await client.DeleteAsync("/api/v1/cart/me/items/999999");

        // Assert
        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task ClearCart_ReturnsNoContent()
    {
        // Arrange
        var email = UniqueEmail("clear");
        var sku = UniqueSku("CLEAR");
        var (client, product) = await CreateProductAndClientAsync(email, sku);

        // Add multiple items
        await client.PostAsJsonAsync("/api/v1/cart/me/items", new AddCartItemRequest { ProductId = product.Id, Quantity = 2 });
        await client.PostAsJsonAsync("/api/v1/cart/me/items", new AddCartItemRequest { ProductId = product.Id, Quantity = 1 });

        // Act
        var response = await client.DeleteAsync("/api/v1/cart/me/items");

        // Assert
        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);

        // Verify cart is empty
        var cart = await client.GetFromJsonAsync<CartResponse>("/api/v1/cart/me");
        Assert.Empty(cart!.Items);
        Assert.Equal(0, cart.ItemCount);
        Assert.Equal(0, cart.UniqueItemCount);
        Assert.Equal(0, cart.Subtotal);
    }

    [Fact]
    public async Task Subtotal_CalculatesCorrectly()
    {
        // Arrange
        var email = UniqueEmail("subtotal");
        var adminClient = AuthTestHelper.CreateAdminClient(_factory);
        var categoryId = await GetOrCreateCategoryAsync(adminClient);

        var product1Response = await adminClient.PostAsJsonAsync("/api/v1/products", new CreateProductRequest
        {
            Name = "Product A",
            Sku = UniqueSku("SUB1"),
            Price = 10.00m,
            StockQuantity = 100,
            CategoryId = categoryId
        });
        var product1 = await product1Response.Content.ReadFromJsonAsync<ProductResponse>();

        var product2Response = await adminClient.PostAsJsonAsync("/api/v1/products", new CreateProductRequest
        {
            Name = "Product B",
            Sku = UniqueSku("SUB2"),
            Price = 20.00m,
            StockQuantity = 50,
            CategoryId = categoryId
        });
        var product2 = await product2Response.Content.ReadFromJsonAsync<ProductResponse>();

        var client = AuthTestHelper.CreateCustomerClient(_factory, UniqueEmail("subtotal"));

        // Add 3 of Product A (10.00 each) = 30.00
        await client.PostAsJsonAsync("/api/v1/cart/me/items", new AddCartItemRequest { ProductId = product1!.Id, Quantity = 3 });
        // Add 2 of Product B (20.00 each) = 40.00
        await client.PostAsJsonAsync("/api/v1/cart/me/items", new AddCartItemRequest { ProductId = product2!.Id, Quantity = 2 });

        // Act
        var cart = await client.GetFromJsonAsync<CartResponse>("/api/v1/cart/me");

        // Assert
        Assert.NotNull(cart);
        Assert.Equal(70.00m, cart!.Subtotal); // 3*10 + 2*20 = 70
        Assert.Equal(5, cart.ItemCount); // 3 + 2 = 5
        Assert.Equal(2, cart.UniqueItemCount); // 2 distinct products
    }

    [Fact]
    public async Task Subtotal_UsesCurrentPriceNotSnapshot()
    {
        // Arrange
        var email = UniqueEmail("pricechange");
        var adminClient = AuthTestHelper.CreateAdminClient(_factory);
        var categoryId = await GetOrCreateCategoryAsync(adminClient);

        // Create product at 10.00
        var productResponse = await adminClient.PostAsJsonAsync("/api/v1/products", new CreateProductRequest
        {
            Name = "Price Change Product",
            Sku = UniqueSku("PRICE"),
            Price = 10.00m,
            StockQuantity = 100,
            CategoryId = categoryId
        });
        var product = await productResponse.Content.ReadFromJsonAsync<ProductResponse>();

        var client = AuthTestHelper.CreateCustomerClient(_factory, email);

        // Add to cart at price 10.00
        var addResponse = await client.PostAsJsonAsync("/api/v1/cart/me/items", new AddCartItemRequest
        {
            ProductId = product!.Id,
            Quantity = 2
        });
        var item = await addResponse.Content.ReadFromJsonAsync<CartItemResponse>();
        Assert.Equal(10.00m, item!.UnitPrice); // Snapshot is 10.00
        Assert.Equal(10.00m, item.CurrentPrice);
        Assert.Equal(20.00m, item.LineTotal);

        // Update product price to 15.00
        await adminClient.PutAsJsonAsync($"/api/v1/products/{product.Id}", new UpdateProductRequest
        {
            Price = 15.00m
        });

        // Act - Get cart again
        var cart = await client.GetFromJsonAsync<CartResponse>("/api/v1/cart/me");

        // Assert - Subtotal should use current price (15.00), not snapshot (10.00)
        var updatedItem = cart!.Items.First(i => i.ProductId == product.Id);
        Assert.Equal(10.00m, updatedItem.UnitPrice); // Snapshot unchanged
        Assert.Equal(15.00m, updatedItem.CurrentPrice); // Current price updated
        Assert.Equal(30.00m, updatedItem.LineTotal); // 2 * 15.00 = 30.00
        Assert.Equal(30.00m, cart.Subtotal);
    }

    [Fact]
    public async Task ItemCount_And_UniqueItemCount_CalculatedCorrectly()
    {
        // Arrange
        var email = UniqueEmail("counts");
        var adminClient = AuthTestHelper.CreateAdminClient(_factory);
        var categoryId = await GetOrCreateCategoryAsync(adminClient);

        var product1Response = await adminClient.PostAsJsonAsync("/api/v1/products", new CreateProductRequest
        {
            Name = "Product 1",
            Sku = UniqueSku("CNT1"),
            Price = 10.00m,
            StockQuantity = 100,
            CategoryId = categoryId
        });
        var product1 = await product1Response.Content.ReadFromJsonAsync<ProductResponse>();

        var product2Response = await adminClient.PostAsJsonAsync("/api/v1/products", new CreateProductRequest
        {
            Name = "Product 2",
            Sku = UniqueSku("CNT2"),
            Price = 20.00m,
            StockQuantity = 100,
            CategoryId = categoryId
        });
        var product2 = await product2Response.Content.ReadFromJsonAsync<ProductResponse>();

        var client = AuthTestHelper.CreateCustomerClient(_factory, email);

        // Add 3 of Product 1, 2 of Product 2
        await client.PostAsJsonAsync("/api/v1/cart/me/items", new AddCartItemRequest { ProductId = product1!.Id, Quantity = 3 });
        await client.PostAsJsonAsync("/api/v1/cart/me/items", new AddCartItemRequest { ProductId = product2!.Id, Quantity = 2 });

        // Act
        var cart = await client.GetFromJsonAsync<CartResponse>("/api/v1/cart/me");

        // Assert
        Assert.NotNull(cart);
        Assert.Equal(5, cart!.ItemCount); // 3 + 2 = 5 total units
        Assert.Equal(2, cart.UniqueItemCount); // 2 distinct products
    }

    // ========== Concurrency Tests ==========

    [Fact]
    public async Task ConcurrentAddSameProduct_ResultsInSingleItemWithSummedQuantity()
    {
        // Arrange
        var email = UniqueEmail("concurrent-add");
        var sku = UniqueSku("CONC");
        var (client, product) = await CreateProductAndClientAsync(email, sku, stock: 100);

        // Act - Fire 5 concurrent requests to add the same product, each with quantity 2
        // Expected: single cart item with quantity 10 (5 * 2)
        var tasks = Enumerable.Range(0, 5).Select(_ =>
            client.PostAsJsonAsync("/api/v1/cart/me/items", new AddCartItemRequest
            {
                ProductId = product.Id,
                Quantity = 2
            })
        ).ToArray();

        var responses = await Task.WhenAll(tasks);

        // Assert - All requests should succeed (201 or 200 for subsequent ones)
        Assert.All(responses, r => Assert.True(r.IsSuccessStatusCode, $"Request failed: {r.StatusCode}"));

        // Verify final cart state
        var cart = await client.GetFromJsonAsync<CartResponse>("/api/v1/cart/me");
        Assert.NotNull(cart);
        Assert.Single(cart!.Items); // Only one item for the product
        Assert.Equal(10, cart.Items[0].Quantity); // 5 requests * 2 = 10
        Assert.Equal(10, cart.ItemCount);
        Assert.Equal(1, cart.UniqueItemCount);
    }

    [Fact]
    public async Task ConcurrentCartCreation_CreatesOnlyOneCart()
    {
        // Arrange - Create ONE customer, then create multiple clients with the SAME token
        var email = UniqueEmail("concurrent-cart");
        var client1 = AuthTestHelper.CreateCustomerClient(_factory, email);
        
        // Extract the token from client1 and create additional clients with the same token
        var token = client1.DefaultRequestHeaders.Authorization!.Parameter!;
        var client2 = _factory.CreateClientWithToken(token);
        var client3 = _factory.CreateClientWithToken(token);

        var adminClient = AuthTestHelper.CreateAdminClient(_factory);
        var categoryId = await GetOrCreateCategoryAsync(adminClient);
        var productResponse = await adminClient.PostAsJsonAsync("/api/v1/products", new CreateProductRequest
        {
            Name = "Concurrent Cart Product",
            Sku = UniqueSku("CONCCART"),
            Price = 15.00m,
            StockQuantity = 100,
            CategoryId = categoryId
        });
        var product = await productResponse.Content.ReadFromJsonAsync<ProductResponse>();

        // Act - All three clients concurrently get their cart (which triggers creation)
        var tasks = new[]
        {
            client1.GetAsync("/api/v1/cart/me"),
            client2.GetAsync("/api/v1/cart/me"),
            client3.GetAsync("/api/v1/cart/me")
        };

        var responses = await Task.WhenAll(tasks);

        // Assert - All should succeed
        Assert.All(responses, r => Assert.Equal(HttpStatusCode.OK, r.StatusCode));

        // Verify all clients see the SAME cart ID
        var carts = await Task.WhenAll(responses.Select(r => r.Content.ReadFromJsonAsync<CartResponse>()));
        var cartIds = carts.Select(c => c!.Id).Distinct().ToList();
        Assert.Single(cartIds); // Only one cart created

        // Now add an item using one client and verify others see it
        await client1.PostAsJsonAsync("/api/v1/cart/me/items", new AddCartItemRequest
        {
            ProductId = product!.Id,
            Quantity = 1
        });

        var cart2 = await client2.GetFromJsonAsync<CartResponse>("/api/v1/cart/me");
        var cart3 = await client3.GetFromJsonAsync<CartResponse>("/api/v1/cart/me");

        Assert.Equal(1, cart2!.Items.Count);
        Assert.Equal(1, cart3!.Items.Count);
        Assert.Equal(cartIds[0], cart2.Id);
        Assert.Equal(cartIds[0], cart3.Id);
    }

    [Fact]
    public async Task ConcurrentUpdateSameItem_LastWriteWinsWithRetry()
    {
        // Arrange
        var email = UniqueEmail("concurrent-update");
        var sku = UniqueSku("CONCUPD");
        var (client, product) = await CreateProductAndClientAsync(email, sku, stock: 100);

        // Add initial item
        var addResponse = await client.PostAsJsonAsync("/api/v1/cart/me/items", new AddCartItemRequest
        {
            ProductId = product.Id,
            Quantity = 5
        });
        var item = await addResponse.Content.ReadFromJsonAsync<CartItemResponse>();

        // Act - Fire concurrent updates to different quantities
        // We use the same client but fire requests in parallel
        var tasks = new[]
        {
            client.PutAsJsonAsync($"/api/v1/cart/me/items/{item!.Id}", new UpdateCartItemRequest { Quantity = 10 }),
            client.PutAsJsonAsync($"/api/v1/cart/me/items/{item.Id}", new UpdateCartItemRequest { Quantity = 15 }),
            client.PutAsJsonAsync($"/api/v1/cart/me/items/{item.Id}", new UpdateCartItemRequest { Quantity = 20 })
        };

        var responses = await Task.WhenAll(tasks);

        // Assert - All should succeed (retry logic handles concurrency)
        Assert.All(responses, r => Assert.True(r.IsSuccessStatusCode, $"Request failed: {r.StatusCode}"));

        // Final quantity should be one of the requested values (last write wins)
        var cart = await client.GetFromJsonAsync<CartResponse>("/api/v1/cart/me");
        Assert.NotNull(cart);
        Assert.Single(cart!.Items);
        Assert.Contains(cart.Items[0].Quantity, new[] { 10, 15, 20 });
    }

    [Fact]
    public async Task ConcurrentAddExceedingStock_RejectsExcessRequests()
    {
        // Arrange
        var email = UniqueEmail("concurrent-stock");
        var sku = UniqueSku("CONCSTK");
        var (client, product) = await CreateProductAndClientAsync(email, sku, stock: 10);

        // Act - Fire 5 concurrent requests, each trying to add 3 (total would be 15 > 10)
        var tasks = Enumerable.Range(0, 5).Select(_ =>
            client.PostAsJsonAsync("/api/v1/cart/me/items", new AddCartItemRequest
            {
                ProductId = product.Id,
                Quantity = 3
            })
        ).ToArray();

        var responses = await Task.WhenAll(tasks);

        // Assert - Some should succeed, some should fail with 409 Conflict
        // Total quantity added should not exceed stock (10)
        var successCount = responses.Count(r => r.IsSuccessStatusCode);
        var conflictCount = responses.Count(r => r.StatusCode == HttpStatusCode.Conflict);

        Assert.True(successCount > 0, "At least one request should succeed");
        Assert.True(conflictCount > 0, "At least one request should be rejected");

        // Verify final quantity doesn't exceed stock
        var cart = await client.GetFromJsonAsync<CartResponse>("/api/v1/cart/me");
        Assert.NotNull(cart);
        Assert.True(cart!.ItemCount <= 10, $"Total quantity {cart.ItemCount} exceeds stock 10");
    }
}