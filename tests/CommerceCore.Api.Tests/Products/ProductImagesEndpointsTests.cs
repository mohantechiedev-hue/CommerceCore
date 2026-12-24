using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using CommerceCore.Api.Dtos.Categories;
using CommerceCore.Api.Dtos.Products;
using CommerceCore.Api.Services;
using CommerceCore.Api.Tests.Infrastructure;

namespace CommerceCore.Api.Tests.Products;

/// <summary>
/// Tests for the admin-only product image endpoints and for serving the stored
/// files. Tests share one database but always create their own product, and the
/// factory gives each test run a private image folder.
/// </summary>
public class ProductImagesEndpointsTests : IClassFixture<ApiFactory>
{
    /// <summary>A real 1x1 transparent PNG, so the signature check passes.</summary>
    private static readonly byte[] TinyPng = Convert.FromBase64String(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==");

    private readonly ApiFactory _factory;
    private readonly HttpClient _client;

    public ProductImagesEndpointsTests(ApiFactory factory)
    {
        _factory = factory;
        _client = AuthTestHelper.CreateAdminClient(factory);
    }

    private static string UniqueName(string prefix) => $"{prefix}-{Guid.NewGuid():N}";

    private async Task<ProductResponse> CreateProductAsync()
    {
        var categoryResponse = await _client.PostAsJsonAsync("/api/v1/categories", new CreateCategoryRequest
        {
            Name = UniqueName("ImageCategory")
        });
        Assert.Equal(HttpStatusCode.Created, categoryResponse.StatusCode);
        var category = await categoryResponse.Content.ReadFromJsonAsync<CategoryResponse>();
        Assert.NotNull(category);

        var productResponse = await _client.PostAsJsonAsync("/api/v1/products", new CreateProductRequest
        {
            Sku = UniqueName("IMG").ToUpperInvariant(),
            Name = UniqueName("ImageProduct"),
            Price = 19.99m,
            StockQuantity = 5,
            CategoryId = category!.Id
        });
        Assert.Equal(HttpStatusCode.Created, productResponse.StatusCode);
        var product = await productResponse.Content.ReadFromJsonAsync<ProductResponse>();
        Assert.NotNull(product);
        return product!;
    }

    private static MultipartFormDataContent ImageForm(
        byte[] bytes,
        string fileName = "test.png",
        string contentType = "image/png")
    {
        var content = new MultipartFormDataContent();
        var file = new ByteArrayContent(bytes);
        file.Headers.ContentType = new MediaTypeHeaderValue(contentType);
        content.Add(file, "file", fileName);
        return content;
    }

    private string StoredPath(ProductResponse product)
    {
        Assert.NotNull(product.ImageUrl);
        var fileName = product.ImageUrl!.Split('/').Last();
        return Path.Combine(_factory.ProductImagesRoot, "products", fileName);
    }

    [Fact]
    public async Task Upload_WithoutToken_ReturnsUnauthorized()
    {
        var product = await CreateProductAsync();
        using var anonymous = _factory.CreateClient();

        var response = await anonymous.PostAsync(
            $"/api/v1/products/{product.Id}/image",
            ImageForm(TinyPng));

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task Upload_AsCustomer_ReturnsForbidden()
    {
        var product = await CreateProductAsync();
        using var customer = AuthTestHelper.CreateCustomerClient(
            _factory,
            AuthTestHelper.UniqueEmail("image-customer"));

        var response = await customer.PostAsync(
            $"/api/v1/products/{product.Id}/image",
            ImageForm(TinyPng));

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Fact]
    public async Task Upload_UnknownProduct_ReturnsNotFound()
    {
        var response = await _client.PostAsync(
            "/api/v1/products/999999/image",
            ImageForm(TinyPng));

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task Upload_MissingFile_ReturnsBadRequest()
    {
        var product = await CreateProductAsync();
        using var content = new MultipartFormDataContent
        {
            { new StringContent("not an image"), "note" }
        };

        var response = await _client.PostAsync(
            $"/api/v1/products/{product.Id}/image",
            content);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Upload_EmptyFile_ReturnsBadRequest()
    {
        var product = await CreateProductAsync();

        var response = await _client.PostAsync(
            $"/api/v1/products/{product.Id}/image",
            ImageForm([]));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Upload_FileOverFiveMegabytes_ReturnsBadRequest()
    {
        var product = await CreateProductAsync();
        var oversized = new byte[(5 * 1024 * 1024) + 1];

        var response = await _client.PostAsync(
            $"/api/v1/products/{product.Id}/image",
            ImageForm(oversized));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Upload_Svg_ReturnsBadRequest()
    {
        var product = await CreateProductAsync();
        var svg = "<svg xmlns=\"http://www.w3.org/2000/svg\"><script>alert(1)</script></svg>"u8.ToArray();

        var response = await _client.PostAsync(
            $"/api/v1/products/{product.Id}/image",
            ImageForm(svg, "test.svg", "image/svg+xml"));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Upload_TextClaimingToBePng_ReturnsBadRequest()
    {
        var product = await CreateProductAsync();
        var text = "This is definitely not a PNG."u8.ToArray();

        var response = await _client.PostAsync(
            $"/api/v1/products/{product.Id}/image",
            ImageForm(text, "fake.png", "image/png"));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Upload_Png_StoresFileAndReturnsPublicUrl()
    {
        var product = await CreateProductAsync();

        var response = await _client.PostAsync(
            $"/api/v1/products/{product.Id}/image",
            ImageForm(TinyPng));

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var updated = await response.Content.ReadFromJsonAsync<ProductResponse>();
        Assert.NotNull(updated);
        Assert.NotNull(updated!.ImageUrl);
        Assert.StartsWith("/uploads/products/", updated.ImageUrl);
        Assert.EndsWith(".png", updated.ImageUrl);
        Assert.True(File.Exists(StoredPath(updated)));
    }

    [Fact]
    public async Task Upload_JpegAndWebp_AreAccepted()
    {
        var jpeg = new byte[] { 0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46, 0x00, 0x01 };
        var webp = new byte[]
        {
            (byte)'R', (byte)'I', (byte)'F', (byte)'F',
            0x24, 0x00, 0x00, 0x00,
            (byte)'W', (byte)'E', (byte)'B', (byte)'P'
        };

        var jpegProduct = await CreateProductAsync();
        var jpegResponse = await _client.PostAsync(
            $"/api/v1/products/{jpegProduct.Id}/image",
            ImageForm(jpeg, "photo.jpg", "image/jpeg"));
        Assert.Equal(HttpStatusCode.OK, jpegResponse.StatusCode);
        var jpegUpdated = await jpegResponse.Content.ReadFromJsonAsync<ProductResponse>();
        Assert.EndsWith(".jpg", jpegUpdated!.ImageUrl);

        var webpProduct = await CreateProductAsync();
        var webpResponse = await _client.PostAsync(
            $"/api/v1/products/{webpProduct.Id}/image",
            ImageForm(webp, "photo.webp", "image/webp"));
        Assert.Equal(HttpStatusCode.OK, webpResponse.StatusCode);
        var webpUpdated = await webpResponse.Content.ReadFromJsonAsync<ProductResponse>();
        Assert.EndsWith(".webp", webpUpdated!.ImageUrl);
    }

    [Fact]
    public async Task Upload_Replacement_DeletesTheOldFile()
    {
        var product = await CreateProductAsync();

        var firstResponse = await _client.PostAsync(
            $"/api/v1/products/{product.Id}/image",
            ImageForm(TinyPng));
        var first = await firstResponse.Content.ReadFromJsonAsync<ProductResponse>();
        var firstPath = StoredPath(first!);
        Assert.True(File.Exists(firstPath));

        var secondResponse = await _client.PostAsync(
            $"/api/v1/products/{product.Id}/image",
            ImageForm(TinyPng));
        Assert.Equal(HttpStatusCode.OK, secondResponse.StatusCode);
        var second = await secondResponse.Content.ReadFromJsonAsync<ProductResponse>();

        Assert.NotEqual(first.ImageUrl, second!.ImageUrl);
        Assert.True(File.Exists(StoredPath(second)));
        Assert.False(File.Exists(firstPath));
    }

    [Fact]
    public async Task Delete_RemovesImageAndStopsServingTheFile()
    {
        var product = await CreateProductAsync();

        var uploadResponse = await _client.PostAsync(
            $"/api/v1/products/{product.Id}/image",
            ImageForm(TinyPng));
        var uploaded = await uploadResponse.Content.ReadFromJsonAsync<ProductResponse>();
        var storedPath = StoredPath(uploaded!);

        var deleteResponse = await _client.DeleteAsync($"/api/v1/products/{product.Id}/image");

        Assert.Equal(HttpStatusCode.OK, deleteResponse.StatusCode);
        var deleted = await deleteResponse.Content.ReadFromJsonAsync<ProductResponse>();
        Assert.NotNull(deleted);
        Assert.Null(deleted!.ImageUrl);
        Assert.False(File.Exists(storedPath));

        var fileResponse = await _client.GetAsync(uploaded.ImageUrl);
        Assert.Equal(HttpStatusCode.NotFound, fileResponse.StatusCode);
    }

    [Fact]
    public async Task Delete_WhenProductHasNoImage_ReturnsProductUnchanged()
    {
        var product = await CreateProductAsync();

        var response = await _client.DeleteAsync($"/api/v1/products/{product.Id}/image");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<ProductResponse>();
        Assert.Null(body!.ImageUrl);
    }

    [Fact]
    public async Task Delete_WithoutToken_ReturnsUnauthorized()
    {
        var product = await CreateProductAsync();
        using var anonymous = _factory.CreateClient();

        var response = await anonymous.DeleteAsync($"/api/v1/products/{product.Id}/image");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task Upload_ToDeactivatedProduct_ReturnsNotFound()
    {
        var product = await CreateProductAsync();
        var deactivate = await _client.DeleteAsync($"/api/v1/products/{product.Id}");
        Assert.Equal(HttpStatusCode.NoContent, deactivate.StatusCode);

        var response = await _client.PostAsync(
            $"/api/v1/products/{product.Id}/image",
            ImageForm(TinyPng));

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task GetProduct_IncludesImageUrl_AndFileIsServedWithCacheHeaders()
    {
        var product = await CreateProductAsync();
        var uploadResponse = await _client.PostAsync(
            $"/api/v1/products/{product.Id}/image",
            ImageForm(TinyPng));
        var uploaded = await uploadResponse.Content.ReadFromJsonAsync<ProductResponse>();

        var detail = await _client.GetFromJsonAsync<ProductResponse>(
            $"/api/v1/products/{product.Id}");
        Assert.Equal(uploaded!.ImageUrl, detail!.ImageUrl);

        var list = await _client.GetFromJsonAsync<PagedResponse<ProductResponse>>(
            $"/api/v1/products?search={Uri.EscapeDataString(product.Sku)}");
        Assert.NotNull(list);
        var listed = Assert.Single(list!.Items);
        Assert.Equal(uploaded.ImageUrl, listed.ImageUrl);

        var fileResponse = await _client.GetAsync(uploaded.ImageUrl);
        Assert.Equal(HttpStatusCode.OK, fileResponse.StatusCode);
        Assert.Equal("image/png", fileResponse.Content.Headers.ContentType?.MediaType);
        Assert.NotNull(fileResponse.Headers.CacheControl);
        Assert.True(fileResponse.Headers.CacheControl!.Public);
        Assert.Contains(
            fileResponse.Headers.CacheControl.Extensions,
            extension => extension.Name.Equals("immutable", StringComparison.OrdinalIgnoreCase));
    }
}
