using System.Net;
using System.Net.Http.Json;
using CommerceCore.Api.Dtos.Categories;
using CommerceCore.Api.Tests.Infrastructure;

namespace CommerceCore.Api.Tests.Categories;

/// <summary>
/// End-to-end tests for the categories endpoints. Each test creates its own
/// uniquely named data, so tests can share one database safely.
/// </summary>
public class CategoriesEndpointsTests : IClassFixture<ApiFactory>
{
    private readonly ApiFactory _factory;
    private readonly HttpClient _client;

    public CategoriesEndpointsTests(ApiFactory factory)
    {
        _factory = factory;
        // Categories mutations are admin-only, so act as an admin throughout.
        _client = AuthTestHelper.CreateAdminClient(factory);
    }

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

    [Fact]
    public async Task Create_WithValidRequest_ReturnsCreatedCategory()
    {
        var name = UniqueName("Electronics");

        var response = await _client.PostAsJsonAsync("/api/v1/categories", new CreateCategoryRequest
        {
            Name = name,
            Description = "Devices and accessories"
        });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        Assert.NotNull(response.Headers.Location);

        var body = await response.Content.ReadFromJsonAsync<CategoryResponse>();
        Assert.NotNull(body);
        Assert.True(body!.Id > 0);
        Assert.Equal(name, body.Name);
        Assert.Equal("Devices and accessories", body.Description);
        Assert.True(body.IsActive);
    }

    [Fact]
    public async Task Create_WithoutName_ReturnsBadRequest()
    {
        var response = await _client.PostAsJsonAsync("/api/v1/categories", new CreateCategoryRequest
        {
            Name = string.Empty
        });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Create_WithWhitespaceOnlyName_ReturnsBadRequest()
    {
        var response = await _client.PostAsJsonAsync("/api/v1/categories", new CreateCategoryRequest
        {
            Name = "   "
        });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Create_WithDuplicateName_ReturnsConflict()
    {
        var name = UniqueName("Books");
        await CreateCategoryAsync(name);

        var response = await _client.PostAsJsonAsync("/api/v1/categories", new CreateCategoryRequest
        {
            Name = name
        });

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
    }

    [Fact]
    public async Task Create_WithDuplicateNameDifferentCasing_ReturnsConflict()
    {
        var name = UniqueName("Toys");
        await CreateCategoryAsync(name);

        var response = await _client.PostAsJsonAsync("/api/v1/categories", new CreateCategoryRequest
        {
            Name = name.ToUpperInvariant()
        });

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
    }

    [Fact]
    public async Task GetAll_ReturnsCreatedCategories()
    {
        var first = await CreateCategoryAsync();
        var second = await CreateCategoryAsync();

        var categories = await _client.GetFromJsonAsync<List<CategoryResponse>>("/api/v1/categories");

        Assert.NotNull(categories);
        Assert.Contains(categories!, category => category.Id == first.Id);
        Assert.Contains(categories!, category => category.Id == second.Id);
    }

    [Fact]
    public async Task GetById_ReturnsCategory()
    {
        var created = await CreateCategoryAsync();

        var category = await _client.GetFromJsonAsync<CategoryResponse>($"/api/v1/categories/{created.Id}");

        Assert.NotNull(category);
        Assert.Equal(created.Id, category!.Id);
        Assert.Equal(created.Name, category.Name);
    }

    [Fact]
    public async Task Update_ChangesNameAndDescription()
    {
        var created = await CreateCategoryAsync();
        var newName = UniqueName("Updated");

        var response = await _client.PutAsJsonAsync($"/api/v1/categories/{created.Id}", new UpdateCategoryRequest
        {
            Name = newName,
            Description = "Updated description"
        });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);

        var updated = await response.Content.ReadFromJsonAsync<CategoryResponse>();
        Assert.NotNull(updated);
        Assert.Equal(created.Id, updated!.Id);
        Assert.Equal(newName, updated.Name);
        Assert.Equal("Updated description", updated.Description);
    }

    [Fact]
    public async Task Delete_DeactivatesCategory()
    {
        var created = await CreateCategoryAsync();

        var deleteResponse = await _client.DeleteAsync($"/api/v1/categories/{created.Id}");
        Assert.Equal(HttpStatusCode.NoContent, deleteResponse.StatusCode);

        var getResponse = await _client.GetAsync($"/api/v1/categories/{created.Id}");
        Assert.Equal(HttpStatusCode.NotFound, getResponse.StatusCode);

        var categories = await _client.GetFromJsonAsync<List<CategoryResponse>>("/api/v1/categories");
        Assert.NotNull(categories);
        Assert.DoesNotContain(categories!, category => category.Id == created.Id);
    }

    [Fact]
    public async Task GetById_WithUnknownId_ReturnsNotFound()
    {
        var response = await _client.GetAsync("/api/v1/categories/999999");

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task GetAdmin_ReturnsInactiveCategories_WhilePublicListStaysActiveOnly()
    {
        var active = await CreateCategoryAsync();
        var inactive = await CreateCategoryAsync();
        var deleteResponse = await _client.DeleteAsync($"/api/v1/categories/{inactive.Id}");
        Assert.Equal(HttpStatusCode.NoContent, deleteResponse.StatusCode);

        var adminCategories = await _client.GetFromJsonAsync<List<CategoryResponse>>("/api/v1/categories/admin");
        var publicCategories = await _client.GetFromJsonAsync<List<CategoryResponse>>("/api/v1/categories");

        Assert.NotNull(adminCategories);
        Assert.Contains(adminCategories!, category => category.Id == active.Id && category.IsActive);
        Assert.Contains(adminCategories!, category => category.Id == inactive.Id && !category.IsActive);

        Assert.NotNull(publicCategories);
        Assert.Contains(publicCategories!, category => category.Id == active.Id);
        Assert.DoesNotContain(publicCategories!, category => category.Id == inactive.Id);
    }

    [Fact]
    public async Task GetAdmin_AsGuest_ReturnsUnauthorized()
    {
        using var guest = _factory.CreateClient();

        var response = await guest.GetAsync("/api/v1/categories/admin");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task GetAdmin_AsCustomer_ReturnsForbidden()
    {
        using var customer = AuthTestHelper.CreateCustomerClient(
            _factory,
            $"category-viewer-{Guid.NewGuid():N}@test.com");

        var response = await customer.GetAsync("/api/v1/categories/admin");

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Fact]
    public async Task Reactivate_InactiveCategory_RestoresItToPublicList()
    {
        var created = await CreateCategoryAsync();
        var deleteResponse = await _client.DeleteAsync($"/api/v1/categories/{created.Id}");
        Assert.Equal(HttpStatusCode.NoContent, deleteResponse.StatusCode);

        var response = await _client.PutAsync($"/api/v1/categories/{created.Id}/reactivate", content: null);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var reactivated = await response.Content.ReadFromJsonAsync<CategoryResponse>();
        Assert.NotNull(reactivated);
        Assert.Equal(created.Id, reactivated!.Id);
        Assert.True(reactivated.IsActive);

        var publicCategories = await _client.GetFromJsonAsync<List<CategoryResponse>>("/api/v1/categories");
        Assert.NotNull(publicCategories);
        Assert.Contains(publicCategories!, category => category.Id == created.Id);
    }

    [Fact]
    public async Task Reactivate_WhenAnActiveCategoryUsesTheName_ReturnsConflict()
    {
        var name = UniqueName("SharedName");
        var first = await CreateCategoryAsync(name);
        var deleteResponse = await _client.DeleteAsync($"/api/v1/categories/{first.Id}");
        Assert.Equal(HttpStatusCode.NoContent, deleteResponse.StatusCode);

        // The filtered unique index only covers active rows, so a new active
        // category may reuse the old name.
        await CreateCategoryAsync(name);

        var response = await _client.PutAsync($"/api/v1/categories/{first.Id}/reactivate", content: null);

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
    }

    [Fact]
    public async Task Reactivate_ActiveOrUnknownCategory_ReturnsNotFound()
    {
        var active = await CreateCategoryAsync();

        var activeResponse = await _client.PutAsync($"/api/v1/categories/{active.Id}/reactivate", content: null);
        var unknownResponse = await _client.PutAsync("/api/v1/categories/999999/reactivate", content: null);

        Assert.Equal(HttpStatusCode.NotFound, activeResponse.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, unknownResponse.StatusCode);
    }
}
