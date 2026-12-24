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
/// End-to-end tests for the order endpoints.
/// Each test creates its own uniquely named data, so tests can share one database safely.
/// </summary>
public class OrderEndpointsTests : IClassFixture<ApiFactory>
{
    private readonly ApiFactory _factory;

    public OrderEndpointsTests(ApiFactory factory)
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

    private async Task<OrderResponse> CreateOrderAndGetResponse(HttpClient client, int productId, int quantity)
    {
        // Add the item only when the caller has not already prepared the cart.
        var cart = await client.GetFromJsonAsync<CartResponse>("/api/v1/cart/me");
        if (cart?.Items.All(item => item.ProductId != productId) != false)
        {
            var addResponse = await client.PostAsJsonAsync("/api/v1/cart/me/items", new AddCartItemRequest
            {
                ProductId = productId,
                Quantity = quantity
            });
            addResponse.EnsureSuccessStatusCode();
        }

        var orderResponse = await client.PostAsJsonAsync("/api/v1/orders/me", new CreateOrderRequest());
        orderResponse.EnsureSuccessStatusCode();
        return (await orderResponse.Content.ReadFromJsonAsync<OrderResponse>())!;
    }

    // ========== Order Creation Tests ==========

    [Fact]
    public async Task CreateOrder_ValidCart_ReturnsOrderWithItems()
    {
        // Arrange
        var email = UniqueEmail("validorder");
        var sku = UniqueSku("VALID");
        var (client, product) = await CreateProductAndClientAsync(email, sku, price: 19.99m, stock: 50);

        // Act
        var order = await CreateOrderAndGetResponse(client, product.Id, 2);

        // Assert
        Assert.NotNull(order);
        Assert.Equal(1, order.Items.Count);
        Assert.Equal(product.Id, order.Items[0].ProductId);
        Assert.Equal(product.Name, order.Items[0].ProductName);
        Assert.Equal(product.Sku, order.Items[0].ProductSku);
        Assert.Equal(2, order.Items[0].Quantity);
        Assert.Equal(product.Price, order.Items[0].UnitPrice);
        Assert.Equal(2 * product.Price, order.Subtotal);
        Assert.Equal(OrderStatus.Pending, order.Status);
    }

    [Fact]
    public async Task CreateOrder_EmptyCart_ReturnsBadRequest()
    {
        // Arrange
        var email = UniqueEmail("emptycart");
        var client = AuthTestHelper.CreateCustomerClient(_factory, email);

        // Act
        var response = await client.PostAsJsonAsync("/api/v1/orders/me", new CreateOrderRequest());

        // Assert
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task CreateOrder_InsufficientStock_ReturnsConflict()
    {
        // Arrange - Create product with high stock, add 6 to cart, then reduce stock to 5
        var email = UniqueEmail("exceedstock");
        var sku = UniqueSku("EXCEED");
        var (client, product) = await CreateProductAndClientAsync(email, sku, stock: 100);
        var adminClient = AuthTestHelper.CreateAdminClient(_factory);

        // Add 6 items to cart (stock is 100, so this succeeds)
        await client.PostAsJsonAsync("/api/v1/cart/me/items", new AddCartItemRequest
        {
            ProductId = product.Id,
            Quantity = 6
        });

        // Reduce stock to 5 via admin (simulating stock change between cart add and checkout)
        await adminClient.PutAsJsonAsync($"/api/v1/products/{product.Id}", new UpdateProductRequest
        {
            StockQuantity = 5
        });

        // Act - Try to checkout with 6 items but only 5 in stock
        var response = await client.PostAsJsonAsync("/api/v1/orders/me", new CreateOrderRequest());

        // Assert
        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
    }

    [Fact]
    public async Task CreateOrder_InactiveProduct_ReturnsBadRequest()
    {
        // Arrange
        var email = UniqueEmail("inactiveorder");
        var sku = UniqueSku("INACTIVE");
        var (client, product) = await CreateProductAndClientAsync(email, sku, isActive: false);

        // Act
        var response = await client.PostAsJsonAsync("/api/v1/orders/me", new CreateOrderRequest());

        // Assert
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task CreateOrder_ClearsCartAfterCheckout()
    {
        // Arrange
        var email = UniqueEmail("clearcart");
        var sku = UniqueSku("CLEARCART");
        var (client, product) = await CreateProductAndClientAsync(email, sku, stock: 50);

        await client.PostAsJsonAsync("/api/v1/cart/me/items", new AddCartItemRequest
        {
            ProductId = product.Id,
            Quantity = 2
        });

        // Act
        await CreateOrderAndGetResponse(client, product.Id, 2);

        // Assert - cart should be empty
        var cart = await client.GetFromJsonAsync<CartResponse>("/api/v1/cart/me");
        Assert.Empty(cart!.Items);
    }

    [Fact]
    public async Task CreateOrder_DeductsStockTransactionally()
    {
        // Arrange
        var email = UniqueEmail("deductstock");
        var sku = UniqueSku("DEDSTK");
        var (client, product) = await CreateProductAndClientAsync(email, sku, stock: 50);

        // Act
        await CreateOrderAndGetResponse(client, product.Id, 3);

        // Assert - stock should be deducted
        var adminClient = AuthTestHelper.CreateAdminClient(_factory);
        var productResponse = await adminClient.GetAsync($"/api/v1/products/{product.Id}");
        productResponse.EnsureSuccessStatusCode();
        var updatedProduct = await productResponse.Content.ReadFromJsonAsync<ProductResponse>();
        Assert.Equal(47, updatedProduct!.StockQuantity); // 50 - 3 = 47
    }

    [Fact]
    public async Task CreateOrder_UsesCurrentProductPriceNotCartSnapshot()
    {
        // Arrange
        var email = UniqueEmail("pricechange");
        var sku = UniqueSku("PRICECHG");
        var (client, product) = await CreateProductAndClientAsync(email, sku, price: 10.00m, stock: 100);
        var adminClient = AuthTestHelper.CreateAdminClient(_factory);

        // Add to cart at price 10.00
        await client.PostAsJsonAsync("/api/v1/cart/me/items", new AddCartItemRequest
        {
            ProductId = product.Id,
            Quantity = 2
        });

        // Update product price to 15.00
        await adminClient.PutAsJsonAsync($"/api/v1/products/{product.Id}", new UpdateProductRequest
        {
            Price = 15.00m
        });

        // Act - Create order (should use current price 15.00, not cart snapshot 10.00)
        var order = await CreateOrderAndGetResponse(client, product.Id, 2);

        // Assert
        Assert.Equal(15.00m, order.Items[0].UnitPrice); // Current price at checkout
        Assert.Equal(30.00m, order.Subtotal); // 2 * 15.00 = 30.00
    }

    [Fact]
    public async Task CreateOrder_SnapshotsProductNameAndSku()
    {
        // Arrange
        var email = UniqueEmail("snapshot");
        var sku = UniqueSku("SNAPSHOT");
        var (client, product) = await CreateProductAndClientAsync(email, sku, price: 25.00m, stock: 100);
        var adminClient = AuthTestHelper.CreateAdminClient(_factory);

        // Add to cart
        await client.PostAsJsonAsync("/api/v1/cart/me/items", new AddCartItemRequest
        {
            ProductId = product.Id,
            Quantity = 1
        });

        // Rename product and change SKU
        await adminClient.PutAsJsonAsync($"/api/v1/products/{product.Id}", new UpdateProductRequest
        {
            Name = "New Product Name",
            Sku = "NEWSKU123"
        });

        // Act - Create order
        var order = await CreateOrderAndGetResponse(client, product.Id, 1);

        // Assert - Order should have current name and SKU at checkout time (per requirements)
        Assert.Equal("New Product Name", order.Items[0].ProductName);
        Assert.Equal("NEWSKU123", order.Items[0].ProductSku);
    }

    // ========== Customer Order Retrieval Tests ==========

    [Fact]
    public async Task GetMyOrders_ReturnsPagedList()
    {
        // Arrange
        var email = UniqueEmail("myorders");
        var sku = UniqueSku("MYORD");
        var (client, product) = await CreateProductAndClientAsync(email, sku, stock: 100);

        // Create 3 orders
        for (int i = 0; i < 3; i++)
        {
            await CreateOrderAndGetResponse(client, product.Id, 1);
        }

        // Act
        var response = await client.GetAsync("/api/v1/orders/me?page=1&pageSize=2");
        response.EnsureSuccessStatusCode();
        var paged = await response.Content.ReadFromJsonAsync<PagedResponse<OrderResponse>>();

        // Assert
        Assert.NotNull(paged);
        Assert.Equal(3, paged!.TotalCount);
        Assert.Equal(2, paged.Items.Count);
        Assert.Equal(1, paged.Page);
        Assert.Equal(2, paged.PageSize);
        Assert.Equal(2, paged.TotalPages);
    }

    [Fact]
    public async Task GetMyOrderById_ReturnsOrder()
    {
        // Arrange
        var email = UniqueEmail("getorder");
        var sku = UniqueSku("GETORD");
        var (client, product) = await CreateProductAndClientAsync(email, sku, stock: 100);

        var order = await CreateOrderAndGetResponse(client, product.Id, 2);

        // Act
        var response = await client.GetAsync($"/api/v1/orders/me/{order.Id}");
        response.EnsureSuccessStatusCode();
        var retrieved = await response.Content.ReadFromJsonAsync<OrderResponse>();

        // Assert
        Assert.NotNull(retrieved);
        Assert.Equal(order.Id, retrieved!.Id);
        Assert.Equal(order.Subtotal, retrieved.Subtotal);
        Assert.Equal(order.Items.Count, retrieved.Items.Count);
    }

    [Fact]
    public async Task GetMyOrderById_NotOwned_ReturnsNotFound()
    {
        // Arrange - Create two customers
        var email1 = UniqueEmail("cust1");
        var email2 = UniqueEmail("cust2");
        var client1 = AuthTestHelper.CreateCustomerClient(_factory, email1);
        var client2 = AuthTestHelper.CreateCustomerClient(_factory, email2);

        var adminClient = AuthTestHelper.CreateAdminClient(_factory);
        var categoryId = await GetOrCreateCategoryAsync(adminClient);
        var productResponse = await adminClient.PostAsJsonAsync("/api/v1/products", new CreateProductRequest
        {
            Name = "Test Product",
            Sku = UniqueSku("NOTOWN"),
            Price = 15.00m,
            StockQuantity = 100,
            CategoryId = categoryId
        });
        var product = await productResponse.Content.ReadFromJsonAsync<ProductResponse>();

        // Customer 1 creates an order
        await client1.PostAsJsonAsync("/api/v1/cart/me/items", new AddCartItemRequest { ProductId = product!.Id, Quantity = 1 });
        var orderResponse = await client1.PostAsJsonAsync("/api/v1/orders/me", new CreateOrderRequest());
        var order = await orderResponse.Content.ReadFromJsonAsync<OrderResponse>();

        // Act - Customer 2 tries to access Customer 1's order
        var response = await client2.GetAsync($"/api/v1/orders/me/{order!.Id}");

        // Assert - Should return 404 (not 403, to prevent enumeration)
        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    // ========== Admin Order Tests ==========

    [Fact]
    public async Task Admin_GetAllOrders_ReturnsPagedList()
    {
        // Arrange
        var email = UniqueEmail("adminorders");
        var sku = UniqueSku("ADMORD");
        var (client, product) = await CreateProductAndClientAsync(email, sku, stock: 100);
        var adminClient = AuthTestHelper.CreateAdminClient(_factory);

        // Create 3 orders
        for (int i = 0; i < 3; i++)
        {
            await CreateOrderAndGetResponse(client, product.Id, 1);
        }

        // Act
        var response = await adminClient.GetAsync("/api/v1/orders/admin/orders?page=1&pageSize=2");
        response.EnsureSuccessStatusCode();
        var paged = await response.Content.ReadFromJsonAsync<PagedResponse<OrderResponse>>();

        // Assert
        Assert.NotNull(paged);
        Assert.Equal(3, paged!.TotalCount);
        Assert.Equal(2, paged.Items.Count);
    }

    [Fact]
    public async Task Admin_GetAllOrders_FilterByStatus()
    {
        // Arrange
        var email = UniqueEmail("filterstatus");
        var sku = UniqueSku("FILSTS");
        var (client, product) = await CreateProductAndClientAsync(email, sku, stock: 100);
        var adminClient = AuthTestHelper.CreateAdminClient(_factory);

        // Create 2 orders (both Pending)
        var order1 = await CreateOrderAndGetResponse(client, product.Id, 1);
        var order2 = await CreateOrderAndGetResponse(client, product.Id, 1);

        // Act - Filter by Pending
        var response = await adminClient.GetAsync("/api/v1/orders/admin/orders?status=Pending");
        response.EnsureSuccessStatusCode();
        var paged = await response.Content.ReadFromJsonAsync<PagedResponse<OrderResponse>>();

        // Assert - Our orders should be in the results (other tests may have created orders)
        Assert.NotNull(paged);
        Assert.Contains(paged!.Items, o => o.Id == order1.Id);
        Assert.Contains(paged.Items, o => o.Id == order2.Id);
        Assert.All(paged.Items, o => Assert.Equal(OrderStatus.Pending, o.Status));
    }

    [Fact]
    public async Task Admin_GetAllOrders_SearchByOrderNumber_ReturnsMatchingOrders()
    {
        // Arrange
        var email = UniqueEmail("searchorder");
        var sku = UniqueSku("SRCHORD");
        var (client, product) = await CreateProductAndClientAsync(email, sku, stock: 100);
        var adminClient = AuthTestHelper.CreateAdminClient(_factory);

        var order1 = await CreateOrderAndGetResponse(client, product.Id, 1);
        var order2 = await CreateOrderAndGetResponse(client, product.Id, 1);

        // Act - exact order number, with the display prefix and spaces.
        var exactResponse = await adminClient.GetAsync(
            $"/api/v1/orders/admin/orders?search=%20%23{order2.Id}%20&page=1&pageSize=100");
        exactResponse.EnsureSuccessStatusCode();
        var exactPaged = await exactResponse.Content.ReadFromJsonAsync<PagedResponse<OrderResponse>>();

        // Assert
        Assert.NotNull(exactPaged);
        Assert.Contains(exactPaged!.Items, o => o.Id == order2.Id);
        Assert.DoesNotContain(exactPaged.Items, o => o.Id == order1.Id);
        Assert.All(exactPaged.Items, o => Assert.Contains(order2.Id.ToString(), o.Id.ToString()));

        // Partial order number search, combined with status filter.
        var partialResponse = await adminClient.GetAsync(
            $"/api/v1/orders/admin/orders?search={order2.Id}&status=Pending&page=1&pageSize=100");
        partialResponse.EnsureSuccessStatusCode();
        var partialPaged = await partialResponse.Content.ReadFromJsonAsync<PagedResponse<OrderResponse>>();
        Assert.NotNull(partialPaged);
        Assert.Contains(partialPaged!.Items, o => o.Id == order2.Id);
        Assert.All(partialPaged.Items, o => Assert.Equal(OrderStatus.Pending, o.Status));
    }

    [Fact]
    public async Task Admin_GetAllOrders_SearchWithNoMatchingNumber_ReturnsEmptyPage()
    {
        var adminClient = AuthTestHelper.CreateAdminClient(_factory);

        var response = await adminClient.GetAsync(
            "/api/v1/orders/admin/orders?search=not-an-order-number&page=1&pageSize=20");

        response.EnsureSuccessStatusCode();
        var paged = await response.Content.ReadFromJsonAsync<PagedResponse<OrderResponse>>();
        Assert.NotNull(paged);
        Assert.Empty(paged!.Items);
        Assert.Equal(0, paged.TotalCount);
    }

    [Fact]
    public async Task Admin_GetOrderById_ReturnsOrder()
    {
        // Arrange
        var email = UniqueEmail("adminget");
        var sku = UniqueSku("ADMGET");
        var (client, product) = await CreateProductAndClientAsync(email, sku, stock: 100);
        var adminClient = AuthTestHelper.CreateAdminClient(_factory);

        var order = await CreateOrderAndGetResponse(client, product.Id, 2);

        // Act
        var response = await adminClient.GetAsync($"/api/v1/orders/admin/orders/{order.Id}");
        response.EnsureSuccessStatusCode();
        var retrieved = await response.Content.ReadFromJsonAsync<OrderResponse>();

        // Assert
        Assert.NotNull(retrieved);
        Assert.Equal(order.Id, retrieved!.Id);
    }

    // ========== Status Transition Tests ==========

    [Fact]
    public async Task Admin_UpdateStatus_PendingToConfirmed()
    {
        // Arrange
        var email = UniqueEmail("pendingconfirmed");
        var sku = UniqueSku("PENDCONF");
        var (client, product) = await CreateProductAndClientAsync(email, sku, stock: 100);
        var adminClient = AuthTestHelper.CreateAdminClient(_factory);

        var order = await CreateOrderAndGetResponse(client, product.Id, 1);
        Assert.Equal(OrderStatus.Pending, order.Status);

        // Act
        var response = await adminClient.PutAsJsonAsync($"/api/v1/orders/admin/orders/{order.Id}/status",
            new UpdateOrderStatusRequest { Status = OrderStatus.Confirmed });
        response.EnsureSuccessStatusCode();
        var updated = await response.Content.ReadFromJsonAsync<OrderResponse>();

        // Assert
        Assert.Equal(OrderStatus.Confirmed, updated!.Status);
    }

    [Fact]
    public async Task Admin_UpdateStatus_ConfirmedToShipped()
    {
        // Arrange
        var email = UniqueEmail("confirmedshipped");
        var sku = UniqueSku("CONFSHIP");
        var (client, product) = await CreateProductAndClientAsync(email, sku, stock: 100);
        var adminClient = AuthTestHelper.CreateAdminClient(_factory);

        var order = await CreateOrderAndGetResponse(client, product.Id, 1);
        await adminClient.PutAsJsonAsync($"/api/v1/orders/admin/orders/{order.Id}/status",
            new UpdateOrderStatusRequest { Status = OrderStatus.Confirmed });

        // Act
        var response = await adminClient.PutAsJsonAsync($"/api/v1/orders/admin/orders/{order.Id}/status",
            new UpdateOrderStatusRequest { Status = OrderStatus.Shipped });
        response.EnsureSuccessStatusCode();
        var updated = await response.Content.ReadFromJsonAsync<OrderResponse>();

        // Assert
        Assert.Equal(OrderStatus.Shipped, updated!.Status);
    }

    [Fact]
    public async Task Admin_UpdateStatus_ShippedToDelivered()
    {
        // Arrange
        var email = UniqueEmail("shippeddelivered");
        var sku = UniqueSku("SHIPDEL");
        var (client, product) = await CreateProductAndClientAsync(email, sku, stock: 100);
        var adminClient = AuthTestHelper.CreateAdminClient(_factory);

        var order = await CreateOrderAndGetResponse(client, product.Id, 1);
        await adminClient.PutAsJsonAsync($"/api/v1/orders/admin/orders/{order.Id}/status",
            new UpdateOrderStatusRequest { Status = OrderStatus.Confirmed });
        await adminClient.PutAsJsonAsync($"/api/v1/orders/admin/orders/{order.Id}/status",
            new UpdateOrderStatusRequest { Status = OrderStatus.Shipped });

        // Act
        var response = await adminClient.PutAsJsonAsync($"/api/v1/orders/admin/orders/{order.Id}/status",
            new UpdateOrderStatusRequest { Status = OrderStatus.Delivered });
        response.EnsureSuccessStatusCode();
        var updated = await response.Content.ReadFromJsonAsync<OrderResponse>();

        // Assert
        Assert.Equal(OrderStatus.Delivered, updated!.Status);
    }

    [Fact]
    public async Task Admin_UpdateStatus_PendingToCancelled_RestoresStock()
    {
        // Arrange
        var email = UniqueEmail("pendingcancel");
        var sku = UniqueSku("PENDCANC");
        var (client, product) = await CreateProductAndClientAsync(email, sku, stock: 10, price: 10.00m);
        var adminClient = AuthTestHelper.CreateAdminClient(_factory);

        var order = await CreateOrderAndGetResponse(client, product.Id, 3);
        Assert.Equal(7, (await adminClient.GetFromJsonAsync<ProductResponse>($"/api/v1/products/{product.Id}"))!.StockQuantity);

        // Act - Cancel order
        var response = await adminClient.PutAsJsonAsync($"/api/v1/orders/admin/orders/{order.Id}/status",
            new UpdateOrderStatusRequest { Status = OrderStatus.Cancelled });
        response.EnsureSuccessStatusCode();
        var updated = await response.Content.ReadFromJsonAsync<OrderResponse>();

        // Assert - Status is Cancelled and stock restored
        Assert.Equal(OrderStatus.Cancelled, updated!.Status);
        var updatedProduct = await adminClient.GetFromJsonAsync<ProductResponse>($"/api/v1/products/{product.Id}");
        Assert.Equal(10, updatedProduct!.StockQuantity); // Stock restored to original
    }

    [Fact]
    public async Task Admin_UpdateStatus_ConfirmedToCancelled_RestoresStock()
    {
        // Arrange
        var email = UniqueEmail("confirmedcancel");
        var sku = UniqueSku("CONFCANC");
        var (client, product) = await CreateProductAndClientAsync(email, sku, stock: 10, price: 10.00m);
        var adminClient = AuthTestHelper.CreateAdminClient(_factory);

        var order = await CreateOrderAndGetResponse(client, product.Id, 3);
        await adminClient.PutAsJsonAsync($"/api/v1/orders/admin/orders/{order.Id}/status",
            new UpdateOrderStatusRequest { Status = OrderStatus.Confirmed });
        Assert.Equal(7, (await adminClient.GetFromJsonAsync<ProductResponse>($"/api/v1/products/{product.Id}"))!.StockQuantity);

        // Act - Cancel order
        var response = await adminClient.PutAsJsonAsync($"/api/v1/orders/admin/orders/{order.Id}/status",
            new UpdateOrderStatusRequest { Status = OrderStatus.Cancelled });
        response.EnsureSuccessStatusCode();
        var updated = await response.Content.ReadFromJsonAsync<OrderResponse>();

        // Assert - Status is Cancelled and stock restored
        Assert.Equal(OrderStatus.Cancelled, updated!.Status);
        var updatedProduct = await adminClient.GetFromJsonAsync<ProductResponse>($"/api/v1/products/{product.Id}");
        Assert.Equal(10, updatedProduct!.StockQuantity); // Stock restored to original
    }

    [Fact]
    public async Task Admin_UpdateStatus_ShippedToCancelled_NoStockRestoration()
    {
        // Arrange
        var email = UniqueEmail("shippedcancel");
        var sku = UniqueSku("SHIPCANC");
        var (client, product) = await CreateProductAndClientAsync(email, sku, stock: 10, price: 10.00m);
        var adminClient = AuthTestHelper.CreateAdminClient(_factory);

        var order = await CreateOrderAndGetResponse(client, product.Id, 3);
        await adminClient.PutAsJsonAsync($"/api/v1/orders/admin/orders/{order.Id}/status",
            new UpdateOrderStatusRequest { Status = OrderStatus.Confirmed });
        await adminClient.PutAsJsonAsync($"/api/v1/orders/admin/orders/{order.Id}/status",
            new UpdateOrderStatusRequest { Status = OrderStatus.Shipped });
        Assert.Equal(7, (await adminClient.GetFromJsonAsync<ProductResponse>($"/api/v1/products/{product.Id}"))!.StockQuantity);

        // Act - Try to cancel shipped order
        var response = await adminClient.PutAsJsonAsync($"/api/v1/orders/admin/orders/{order.Id}/status",
            new UpdateOrderStatusRequest { Status = OrderStatus.Cancelled });

        // Assert - Should fail with 400 (invalid transition)
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var updatedProduct = await adminClient.GetFromJsonAsync<ProductResponse>($"/api/v1/products/{product.Id}");
        Assert.Equal(7, updatedProduct!.StockQuantity); // Stock NOT restored
    }

    [Fact]
    public async Task Admin_UpdateStatus_DeliveredToCancelled_NoStockRestoration()
    {
        // Arrange
        var email = UniqueEmail("deliveredcancel");
        var sku = UniqueSku("DELCANC");
        var (client, product) = await CreateProductAndClientAsync(email, sku, stock: 10, price: 10.00m);
        var adminClient = AuthTestHelper.CreateAdminClient(_factory);

        var order = await CreateOrderAndGetResponse(client, product.Id, 3);
        await adminClient.PutAsJsonAsync($"/api/v1/orders/admin/orders/{order.Id}/status",
            new UpdateOrderStatusRequest { Status = OrderStatus.Confirmed });
        await adminClient.PutAsJsonAsync($"/api/v1/orders/admin/orders/{order.Id}/status",
            new UpdateOrderStatusRequest { Status = OrderStatus.Shipped });
        await adminClient.PutAsJsonAsync($"/api/v1/orders/admin/orders/{order.Id}/status",
            new UpdateOrderStatusRequest { Status = OrderStatus.Delivered });
        Assert.Equal(7, (await adminClient.GetFromJsonAsync<ProductResponse>($"/api/v1/products/{product.Id}"))!.StockQuantity);

        // Act - Try to cancel delivered order
        var response = await adminClient.PutAsJsonAsync($"/api/v1/orders/admin/orders/{order.Id}/status",
            new UpdateOrderStatusRequest { Status = OrderStatus.Cancelled });

        // Assert - Should fail with 400 (invalid transition)
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var updatedProduct = await adminClient.GetFromJsonAsync<ProductResponse>($"/api/v1/products/{product.Id}");
        Assert.Equal(7, updatedProduct!.StockQuantity); // Stock NOT restored
    }

    [Fact]
    public async Task Admin_UpdateStatus_CancelledToCancelled_NoStockRestoration()
    {
        // Arrange
        var email = UniqueEmail("cancelledcancel");
        var sku = UniqueSku("CANCCANC");
        var (client, product) = await CreateProductAndClientAsync(email, sku, stock: 10, price: 10.00m);
        var adminClient = AuthTestHelper.CreateAdminClient(_factory);

        var order = await CreateOrderAndGetResponse(client, product.Id, 3);
        await adminClient.PutAsJsonAsync($"/api/v1/orders/admin/orders/{order.Id}/status",
            new UpdateOrderStatusRequest { Status = OrderStatus.Cancelled });
        Assert.Equal(10, (await adminClient.GetFromJsonAsync<ProductResponse>($"/api/v1/products/{product.Id}"))!.StockQuantity); // Restored once

        // Act - Try to cancel again
        var response = await adminClient.PutAsJsonAsync($"/api/v1/orders/admin/orders/{order.Id}/status",
            new UpdateOrderStatusRequest { Status = OrderStatus.Cancelled });

        // Assert - Should fail with 400 (invalid transition, already cancelled)
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var updatedProduct = await adminClient.GetFromJsonAsync<ProductResponse>($"/api/v1/products/{product.Id}");
        Assert.Equal(10, updatedProduct!.StockQuantity); // Stock NOT restored again
    }

    [Fact]
    public async Task Admin_UpdateStatus_InvalidTransition_ReturnsBadRequest()
    {
        // Arrange
        var email = UniqueEmail("invalidtrans");
        var sku = UniqueSku("INVTRANS");
        var (client, product) = await CreateProductAndClientAsync(email, sku, stock: 100);
        var adminClient = AuthTestHelper.CreateAdminClient(_factory);

        var order = await CreateOrderAndGetResponse(client, product.Id, 1);
        await adminClient.PutAsJsonAsync($"/api/v1/orders/admin/orders/{order.Id}/status",
            new UpdateOrderStatusRequest { Status = OrderStatus.Confirmed });

        // Act - Try to go back from Confirmed to Pending (invalid)
        var response = await adminClient.PutAsJsonAsync($"/api/v1/orders/admin/orders/{order.Id}/status",
            new UpdateOrderStatusRequest { Status = OrderStatus.Pending });

        // Assert
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    // ========== Snapshot Tests ==========

    [Fact]
    public async Task Product_RenamedAfterOrder_OrderResponseShowsOriginalName()
    {
        // Arrange
        var email = UniqueEmail("renamedafter");
        var sku = UniqueSku("RENAFT");
        var (client, product) = await CreateProductAndClientAsync(email, sku, price: 20.00m, stock: 100);
        var adminClient = AuthTestHelper.CreateAdminClient(_factory);

        var order = await CreateOrderAndGetResponse(client, product.Id, 1);
        var originalName = order.Items[0].ProductName;

        // Rename product
        await adminClient.PutAsJsonAsync($"/api/v1/products/{product.Id}", new UpdateProductRequest
        {
            Name = "Renamed Product"
        });

        // Act - Get order again
        var response = await client.GetAsync($"/api/v1/orders/me/{order.Id}");
        response.EnsureSuccessStatusCode();
        var retrieved = await response.Content.ReadFromJsonAsync<OrderResponse>();

        // Assert - Order still shows original name
        Assert.Equal(originalName, retrieved!.Items[0].ProductName);
        Assert.NotEqual("Renamed Product", retrieved.Items[0].ProductName);
    }

    [Fact]
    public async Task Product_PriceChangedBeforeCheckout_OrderUsesPriceAtCheckoutTime()
    {
        // Arrange
        var email = UniqueEmail("pricebeforecheckout");
        var sku = UniqueSku("PRCBCK");
        var (client, product) = await CreateProductAndClientAsync(email, sku, price: 10.00m, stock: 100);
        var adminClient = AuthTestHelper.CreateAdminClient(_factory);

        // Add to cart at price 10.00
        await client.PostAsJsonAsync("/api/v1/cart/me/items", new AddCartItemRequest
        {
            ProductId = product.Id,
            Quantity = 2
        });

        // Change price to 15.00 before checkout
        await adminClient.PutAsJsonAsync($"/api/v1/products/{product.Id}", new UpdateProductRequest
        {
            Price = 15.00m
        });

        // Act - Checkout
        var orderResponse = await client.PostAsJsonAsync("/api/v1/orders/me", new CreateOrderRequest());
        orderResponse.EnsureSuccessStatusCode();
        var order = await orderResponse.Content.ReadFromJsonAsync<OrderResponse>();

        // Assert - Order uses price at checkout time (15.00), not cart snapshot (10.00)
        Assert.Equal(15.00m, order!.Items[0].UnitPrice);
        Assert.Equal(30.00m, order.Subtotal);
    }
}