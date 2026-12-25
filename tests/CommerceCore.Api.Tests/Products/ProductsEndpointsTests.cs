using System.Net;
using System.Net.Http.Json;
using CommerceCore.Api.Dtos.Categories;
using CommerceCore.Api.Dtos.Products;
using CommerceCore.Api.Tests.Infrastructure;

namespace CommerceCore.Api.Tests.Products;

/// <summary>
/// End-to-end tests for the products endpoints. Each test creates its own
/// uniquely named data, so tests can share one database safely.
/// </summary>
public class ProductsEndpointsTests : IClassFixture<ApiFactory>
{
    private readonly HttpClient _client;

    public ProductsEndpointsTests(ApiFactory factory)
    {
        // Product mutations are admin-only, so act as an admin throughout.
        _client = AuthTestHelper.CreateAdminClient(factory);
    }

    private static string UniqueSku(string prefix) => $"{prefix}-{Guid.NewGuid():N}".ToUpperInvariant();
    private static string UniqueName(string prefix) => $"{prefix}-{Guid.NewGuid():N}";

    private async Task<CategoryResponse> CreateCategoryAsync(string? name = null, string? description = null)
    {
        var response = await _client.PostAsJsonAsync("/api/v1/categories", new CreateCategoryRequest
        {
            Name = name ?? UniqueName("Category"),
            Description = description
        });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);

        var created = await response.Content.ReadFromJsonAsync<CategoryResponse>();
        Assert.NotNull(created);
        return created!;
    }

    private async Task<ProductResponse> CreateProductAsync(
        string? sku = null,
        string? name = null,
        decimal? price = null,
        int? stock = null,
        int? categoryId = null,
        string? description = null)
    {
        var category = categoryId.HasValue
            ? null
            : await CreateCategoryAsync();

        var response = await _client.PostAsJsonAsync("/api/v1/products", new CreateProductRequest
        {
            Sku = sku ?? UniqueSku("SKU"),
            Name = name ?? UniqueName("Product"),
            Description = description,
            Price = price ?? 99.99m,
            StockQuantity = stock ?? 10,
            CategoryId = categoryId ?? category!.Id
        });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);

        var created = await response.Content.ReadFromJsonAsync<ProductResponse>();
        Assert.NotNull(created);
        return created!;
    }

    [Fact]
    public async Task Create_WithValidRequest_ReturnsCreatedProduct()
    {
        var category = await CreateCategoryAsync(UniqueName("Electronics"), "Electronic devices");
        var sku = UniqueSku("WH");
        var name = UniqueName("Wireless Headphones");

        var response = await _client.PostAsJsonAsync("/api/v1/products", new CreateProductRequest
        {
            Sku = sku,
            Name = name,
            Description = "Premium noise-cancelling headphones",
            Price = 349.99m,
            StockQuantity = 50,
            CategoryId = category.Id
        });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        Assert.NotNull(response.Headers.Location);

        var body = await response.Content.ReadFromJsonAsync<ProductResponse>();
        Assert.NotNull(body);
        Assert.True(body!.Id > 0);
        Assert.Equal(sku, body.Sku);
        Assert.Equal(name, body.Name);
        Assert.Equal("Premium noise-cancelling headphones", body.Description);
        Assert.Equal(349.99m, body.Price);
        Assert.Equal(50, body.StockQuantity);
        Assert.Equal(category.Id, body.CategoryId);
        Assert.Equal(category.Name, body.CategoryName);
        Assert.True(body.IsActive);
    }

    [Fact]
    public async Task Create_WithoutName_ReturnsBadRequest()
    {
        var category = await CreateCategoryAsync();

        var response = await _client.PostAsJsonAsync("/api/v1/products", new CreateProductRequest
        {
            Sku = UniqueSku("TEST"),
            Name = string.Empty,
            Price = 10m,
            StockQuantity = 5,
            CategoryId = category.Id
        });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Create_WithNegativePrice_ReturnsBadRequest()
    {
        var category = await CreateCategoryAsync();

        var response = await _client.PostAsJsonAsync("/api/v1/products", new CreateProductRequest
        {
            Sku = UniqueSku("TEST"),
            Name = "Test Product",
            Price = -5m,
            StockQuantity = 5,
            CategoryId = category.Id
        });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Create_WithZeroPrice_ReturnsBadRequest()
    {
        var category = await CreateCategoryAsync();

        var response = await _client.PostAsJsonAsync("/api/v1/products", new CreateProductRequest
        {
            Sku = UniqueSku("TEST"),
            Name = "Test Product",
            Price = 0m,
            StockQuantity = 5,
            CategoryId = category.Id
        });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Create_WithNegativeStock_ReturnsBadRequest()
    {
        var category = await CreateCategoryAsync();

        var response = await _client.PostAsJsonAsync("/api/v1/products", new CreateProductRequest
        {
            Sku = UniqueSku("TEST"),
            Name = "Test Product",
            Price = 10m,
            StockQuantity = -1,
            CategoryId = category.Id
        });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Create_WithInvalidCategoryId_ReturnsBadRequest()
    {
        var response = await _client.PostAsJsonAsync("/api/v1/products", new CreateProductRequest
        {
            Sku = UniqueSku("TEST"),
            Name = "Test Product",
            Price = 10m,
            StockQuantity = 5,
            CategoryId = 999999
        });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Create_WithInactiveCategory_ReturnsBadRequest()
    {
        var category = await CreateCategoryAsync();
        await _client.DeleteAsync($"/api/v1/categories/{category.Id}");

        var response = await _client.PostAsJsonAsync("/api/v1/products", new CreateProductRequest
        {
            Sku = UniqueSku("TEST"),
            Name = "Test Product",
            Price = 10m,
            StockQuantity = 5,
            CategoryId = category.Id
        });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Create_WithDuplicateSku_ReturnsConflict()
    {
        var category = await CreateCategoryAsync();
        var sku = UniqueSku("DUPLICATE");

        await CreateProductAsync(sku: sku, categoryId: category.Id);

        var response = await _client.PostAsJsonAsync("/api/v1/products", new CreateProductRequest
        {
            Sku = sku,
            Name = "Another Product",
            Price = 20m,
            StockQuantity = 5,
            CategoryId = category.Id
        });

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
    }

    [Fact]
    public async Task Create_WithDuplicateSkuDifferentCasing_ReturnsConflict()
    {
        var category = await CreateCategoryAsync();
        var sku = UniqueSku("CASE");

        await CreateProductAsync(sku: sku, categoryId: category.Id);

        var response = await _client.PostAsJsonAsync("/api/v1/products", new CreateProductRequest
        {
            Sku = sku.ToLowerInvariant(),
            Name = "Another Product",
            Price = 20m,
            StockQuantity = 5,
            CategoryId = category.Id
        });

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
    }

    [Fact]
    public async Task GetAll_ReturnsCreatedProducts()
    {
        var category = await CreateCategoryAsync();
        var first = await CreateProductAsync(categoryId: category.Id);
        var second = await CreateProductAsync(categoryId: category.Id);

        var response = await _client.GetFromJsonAsync<PagedResponse<ProductResponse>>("/api/v1/products");

        Assert.NotNull(response);
        Assert.Contains(response!.Items, p => p.Id == first.Id);
        Assert.Contains(response.Items, p => p.Id == second.Id);
        Assert.Equal(1, response.Page);
        Assert.Equal(20, response.PageSize);
        Assert.True(response.TotalCount >= 2);
    }

    [Fact]
    public async Task GetById_ReturnsProduct()
    {
        var category = await CreateCategoryAsync();
        var created = await CreateProductAsync(categoryId: category.Id);

        var product = await _client.GetFromJsonAsync<ProductResponse>($"/api/v1/products/{created.Id}");

        Assert.NotNull(product);
        Assert.Equal(created.Id, product!.Id);
        Assert.Equal(created.Name, product.Name);
        Assert.Equal(created.Sku, product.Sku);
        Assert.Equal(category.Name, product.CategoryName);
    }

    [Fact]
    public async Task GetById_WithUnknownId_ReturnsNotFound()
    {
        var response = await _client.GetAsync("/api/v1/products/999999");

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task GetById_WithInactiveProduct_ReturnsNotFound()
    {
        var category = await CreateCategoryAsync();
        var created = await CreateProductAsync(categoryId: category.Id);

        await _client.DeleteAsync($"/api/v1/products/{created.Id}");

        var response = await _client.GetAsync($"/api/v1/products/{created.Id}");

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task Update_ChangesFields()
    {
        var category = await CreateCategoryAsync();
        var created = await CreateProductAsync(categoryId: category.Id);
        var newSku = UniqueSku("UPDATED");
        var newName = UniqueName("Updated Product");

        var response = await _client.PutAsJsonAsync($"/api/v1/products/{created.Id}", new UpdateProductRequest
        {
            Sku = newSku,
            Name = newName,
            Description = "Updated description",
            Price = 199.99m,
            StockQuantity = 25,
            CategoryId = category.Id
        });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);

        var updated = await response.Content.ReadFromJsonAsync<ProductResponse>();
        Assert.NotNull(updated);
        Assert.Equal(created.Id, updated!.Id);
        Assert.Equal(newSku, updated.Sku);
        Assert.Equal(newName, updated.Name);
        Assert.Equal("Updated description", updated.Description);
        Assert.Equal(199.99m, updated.Price);
        Assert.Equal(25, updated.StockQuantity);
    }

    [Fact]
    public async Task Update_WithDuplicateSku_ReturnsConflict()
    {
        var category = await CreateCategoryAsync();
        var first = await CreateProductAsync(categoryId: category.Id);
        var second = await CreateProductAsync(categoryId: category.Id);

        var response = await _client.PutAsJsonAsync($"/api/v1/products/{second.Id}", new UpdateProductRequest
        {
            Sku = first.Sku
        });

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
    }

    [Fact]
    public async Task Update_WithInvalidCategoryId_ReturnsBadRequest()
    {
        var category = await CreateCategoryAsync();
        var created = await CreateProductAsync(categoryId: category.Id);

        var response = await _client.PutAsJsonAsync($"/api/v1/products/{created.Id}", new UpdateProductRequest
        {
            CategoryId = 999999
        });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Update_WithInactiveCategory_ReturnsBadRequest()
    {
        var category1 = await CreateCategoryAsync(UniqueName("Cat1"));
        var category2 = await CreateCategoryAsync(UniqueName("Cat2"));
        var created = await CreateProductAsync(categoryId: category1.Id);

        await _client.DeleteAsync($"/api/v1/categories/{category2.Id}");

        var response = await _client.PutAsJsonAsync($"/api/v1/products/{created.Id}", new UpdateProductRequest
        {
            CategoryId = category2.Id
        });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Delete_DeactivatesProduct()
    {
        var category = await CreateCategoryAsync();
        var created = await CreateProductAsync(categoryId: category.Id);

        var deleteResponse = await _client.DeleteAsync($"/api/v1/products/{created.Id}");
        Assert.Equal(HttpStatusCode.NoContent, deleteResponse.StatusCode);

        var getResponse = await _client.GetAsync($"/api/v1/products/{created.Id}");
        Assert.Equal(HttpStatusCode.NotFound, getResponse.StatusCode);

        var products = await _client.GetFromJsonAsync<PagedResponse<ProductResponse>>("/api/v1/products");
        Assert.NotNull(products);
        Assert.DoesNotContain(products!.Items, p => p.Id == created.Id);
    }

    [Fact]
    public async Task Search_ByName_ReturnsMatches()
    {
        var category = await CreateCategoryAsync();
        var targetName = UniqueName("Wireless Headphones");
        var targetSku = UniqueSku("WH1");
        await CreateProductAsync(name: targetName, sku: targetSku, categoryId: category.Id);
        await CreateProductAsync(name: UniqueName("Bluetooth Speaker"), sku: UniqueSku("BS1"), categoryId: category.Id);
        await CreateProductAsync(name: UniqueName("USB Cable"), sku: UniqueSku("UC1"), categoryId: category.Id);

        var response = await _client.GetFromJsonAsync<PagedResponse<ProductResponse>>($"/api/v1/products?search=headphone");

        Assert.NotNull(response);
        Assert.Single(response!.Items);
        Assert.Contains("Headphone", response.Items[0].Name);
    }

    [Fact]
    public async Task Search_BySku_ReturnsMatches()
    {
        var category = await CreateCategoryAsync();
        var sku = UniqueSku("SEARCH");
        await CreateProductAsync(sku: sku, categoryId: category.Id);

        var response = await _client.GetFromJsonAsync<PagedResponse<ProductResponse>>($"/api/v1/products?search={sku.Substring(0, 5)}");

        Assert.NotNull(response);
        Assert.Single(response!.Items);
    }

    [Fact]
    public async Task Filter_ByCategoryId_ReturnsMatches()
    {
        var cat1 = await CreateCategoryAsync(UniqueName("Category One"));
        var cat2 = await CreateCategoryAsync(UniqueName("Category Two"));
        var p1 = await CreateProductAsync(categoryId: cat1.Id, sku: UniqueSku("CAT1"));
        var p2 = await CreateProductAsync(categoryId: cat1.Id, sku: UniqueSku("CAT1B"));
        await CreateProductAsync(categoryId: cat2.Id, sku: UniqueSku("CAT2"));

        var response = await _client.GetFromJsonAsync<PagedResponse<ProductResponse>>($"/api/v1/products?categoryId={cat1.Id}");

        Assert.NotNull(response);
        Assert.Equal(2, response!.Items.Count);
        Assert.Contains(response.Items, p => p.Id == p1.Id);
        Assert.Contains(response.Items, p => p.Id == p2.Id);
        Assert.All(response.Items, p => Assert.Equal(cat1.Id, p.CategoryId));
    }

    [Fact]
    public async Task Filter_ByMinPrice_ReturnsMatches()
    {
        var category = await CreateCategoryAsync();
        var mid = await CreateProductAsync(price: 50m, sku: UniqueSku("MID"), categoryId: category.Id);
        var expensive = await CreateProductAsync(price: 100m, sku: UniqueSku("EXPENSIVE"), categoryId: category.Id);
        await CreateProductAsync(price: 10m, sku: UniqueSku("CHEAP"), categoryId: category.Id);

        var response = await _client.GetFromJsonAsync<PagedResponse<ProductResponse>>("/api/v1/products?minPrice=50");

        Assert.NotNull(response);
        // Check that our specific products are included (there may be others from previous tests)
        Assert.Contains(response!.Items, p => p.Id == mid.Id);
        Assert.Contains(response.Items, p => p.Id == expensive.Id);
        Assert.All(response.Items, p => Assert.True(p.Price >= 50));
    }

    [Fact]
    public async Task Filter_ByMaxPrice_ReturnsMatches()
    {
        var category = await CreateCategoryAsync();
        var cheap = await CreateProductAsync(price: 10m, sku: UniqueSku("CHEAP"), categoryId: category.Id);
        var mid = await CreateProductAsync(price: 50m, sku: UniqueSku("MID"), categoryId: category.Id);
        await CreateProductAsync(price: 100m, sku: UniqueSku("EXPENSIVE"), categoryId: category.Id);

        var response = await _client.GetFromJsonAsync<PagedResponse<ProductResponse>>("/api/v1/products?maxPrice=50");

        Assert.NotNull(response);
        // Check that our specific products are included
        Assert.Contains(response!.Items, p => p.Id == cheap.Id);
        Assert.Contains(response.Items, p => p.Id == mid.Id);
        Assert.All(response.Items, p => Assert.True(p.Price <= 50));
    }

    [Fact]
    public async Task Filter_ByPriceRange_ReturnsMatches()
    {
        var category = await CreateCategoryAsync();
        var mid = await CreateProductAsync(price: 50m, sku: UniqueSku("MID"), categoryId: category.Id);
        await CreateProductAsync(price: 10m, sku: UniqueSku("CHEAP"), categoryId: category.Id);
        await CreateProductAsync(price: 100m, sku: UniqueSku("EXPENSIVE"), categoryId: category.Id);

        var response = await _client.GetFromJsonAsync<PagedResponse<ProductResponse>>("/api/v1/products?minPrice=20&maxPrice=80");

        Assert.NotNull(response);
        // Our mid product should be in the results (there may be others from previous tests in range)
        Assert.Contains(response!.Items, p => p.Id == mid.Id);
        Assert.All(response.Items, p =>
        {
            Assert.True(p.Price >= 20);
            Assert.True(p.Price <= 80);
        });
    }

    [Fact]
    public async Task Combined_Filters_WorkTogether()
    {
        var cat1 = await CreateCategoryAsync(UniqueName("Electronics"));
        var cat2 = await CreateCategoryAsync(UniqueName("Books"));
        var target = await CreateProductAsync(name: "Laptop Pro", price: 1000m, categoryId: cat1.Id, sku: UniqueSku("LP1"));
        await CreateProductAsync(name: "Laptop Air", price: 800m, categoryId: cat1.Id, sku: UniqueSku("LA1"));
        await CreateProductAsync(name: "Programming Book", price: 50m, categoryId: cat2.Id, sku: UniqueSku("PB1"));

        var response = await _client.GetFromJsonAsync<PagedResponse<ProductResponse>>($"/api/v1/products?search=laptop&categoryId={cat1.Id}&minPrice=900");

        Assert.NotNull(response);
        Assert.Single(response!.Items);
        Assert.Equal(target.Id, response.Items[0].Id);
        Assert.Contains("Pro", response.Items[0].Name);
    }

    [Fact]
    public async Task Pagination_ReturnsCorrectPage()
    {
        var category = await CreateCategoryAsync();
        var products = new List<ProductResponse>();
        for (int i = 1; i <= 5; i++)
        {
            var p = await CreateProductAsync(name: $"Product {i}", sku: UniqueSku($"P{i}"), categoryId: category.Id);
            products.Add(p);
        }

        var page1 = await _client.GetFromJsonAsync<PagedResponse<ProductResponse>>($"/api/v1/products?categoryId={category.Id}&page=1&pageSize=2");
        var page2 = await _client.GetFromJsonAsync<PagedResponse<ProductResponse>>($"/api/v1/products?categoryId={category.Id}&page=2&pageSize=2");
        var page3 = await _client.GetFromJsonAsync<PagedResponse<ProductResponse>>($"/api/v1/products?categoryId={category.Id}&page=3&pageSize=2");

        Assert.NotNull(page1);
        Assert.NotNull(page2);
        Assert.NotNull(page3);

        Assert.Equal(1, page1!.Page);
        Assert.Equal(2, page2!.Page);
        Assert.Equal(3, page3!.Page);
        Assert.Equal(2, page1.PageSize);
        Assert.Equal(2, page2.PageSize);
        Assert.Equal(2, page3.PageSize);

        // Filtering by this test's unique category isolates it from products
        // created by other tests sharing the class fixture.
        Assert.Equal(5, page1.TotalCount);
        Assert.Equal(3, page1.TotalPages);
        Assert.Equal(2, page1.Items.Count);
        Assert.Equal(2, page2.Items.Count);
        Assert.Single(page3.Items);

        // Collect all our product IDs from all pages
        var allPageIds = new HashSet<int>();
        allPageIds.UnionWith(page1.Items.Select(p => p.Id));
        allPageIds.UnionWith(page2.Items.Select(p => p.Id));
        allPageIds.UnionWith(page3.Items.Select(p => p.Id));

        // All 5 of our products should be present across the pages
        foreach (var p in products)
        {
            Assert.Contains(allPageIds, id => id == p.Id);
        }

        // Verify no overlap between pages
        var page1Ids = page1.Items.Select(p => p.Id).ToHashSet();
        var page2Ids = page2.Items.Select(p => p.Id).ToHashSet();
        var page3Ids = page3.Items.Select(p => p.Id).ToHashSet();

        Assert.Empty(page1Ids.Intersect(page2Ids));
        Assert.Empty(page2Ids.Intersect(page3Ids));
        Assert.Empty(page1Ids.Intersect(page3Ids));
    }

    [Fact]
    public async Task PageSize_ClampedToMax100()
    {
        var category = await CreateCategoryAsync();
        await CreateProductAsync(categoryId: category.Id);

        var response = await _client.GetFromJsonAsync<PagedResponse<ProductResponse>>("/api/v1/products?pageSize=200");

        Assert.NotNull(response);
        Assert.Equal(100, response!.PageSize);
    }

    [Fact]
    public async Task Page_BelowOne_DefaultsToOne()
    {
        var category = await CreateCategoryAsync();
        await CreateProductAsync(categoryId: category.Id);

        var response = await _client.GetFromJsonAsync<PagedResponse<ProductResponse>>("/api/v1/products?page=0");

        Assert.NotNull(response);
        Assert.Equal(1, response!.Page);
    }

    private class PagedResponse<T>
    {
        public IReadOnlyList<T> Items { get; set; } = [];
        public int Page { get; set; }
        public int PageSize { get; set; }
        public int TotalCount { get; set; }
        public int TotalPages { get; set; }
    }
}