using CommerceCore.Api.Dtos.Products;

namespace CommerceCore.Api.Services;

/// <summary>
/// Business operations for products. Controllers depend on this
/// abstraction, which makes the logic easy to test and swap later.
/// </summary>
public interface IProductService
{
    Task<PagedResponse<ProductResponse>> GetAllAsync(
        string? search = null,
        int? categoryId = null,
        decimal? minPrice = null,
        decimal? maxPrice = null,
        string? sortBy = null,
        string? sortOrder = null,
        int page = 1,
        int pageSize = 20,
        CancellationToken cancellationToken = default);

    /// <summary>
    /// Paged product list for staff/admin screens. Unlike the public list this
    /// can include inactive products and filter by active status.
    /// </summary>
    Task<PagedResponse<ProductResponse>> GetAllAdminAsync(
        string? search = null,
        int? categoryId = null,
        decimal? minPrice = null,
        decimal? maxPrice = null,
        string? sortBy = null,
        string? sortOrder = null,
        bool? isActive = null,
        int page = 1,
        int pageSize = 20,
        CancellationToken cancellationToken = default);

    Task<ProductResponse?> GetByIdAsync(int id, CancellationToken cancellationToken = default);

    Task<ProductResponse> CreateAsync(CreateProductRequest request, CancellationToken cancellationToken = default);

    Task<ProductResponse?> UpdateAsync(int id, UpdateProductRequest request, CancellationToken cancellationToken = default);

    Task<bool> DeactivateAsync(int id, CancellationToken cancellationToken = default);

    Task<bool> ReactivateAsync(int id, CancellationToken cancellationToken = default);
}

/// <summary>
/// Generic paged response envelope.
/// </summary>
public class PagedResponse<T>
{
    public IReadOnlyList<T> Items { get; init; } = [];
    public int Page { get; init; }
    public int PageSize { get; init; }
    public int TotalCount { get; init; }
    public int TotalPages => TotalCount == 0 ? 0 : (int)Math.Ceiling((double)TotalCount / PageSize);
}