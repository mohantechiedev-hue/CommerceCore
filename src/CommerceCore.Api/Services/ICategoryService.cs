using CommerceCore.Api.Dtos.Categories;

namespace CommerceCore.Api.Services;

/// <summary>
/// Business operations for categories. Controllers depend on this
/// abstraction, which makes the logic easy to test and swap later.
/// </summary>
public interface ICategoryService
{
    Task<IReadOnlyList<CategoryResponse>> GetAllAsync(CancellationToken cancellationToken = default);

    Task<CategoryResponse?> GetByIdAsync(int id, CancellationToken cancellationToken = default);

    Task<CategoryResponse> CreateAsync(CreateCategoryRequest request, CancellationToken cancellationToken = default);

    Task<CategoryResponse?> UpdateAsync(int id, UpdateCategoryRequest request, CancellationToken cancellationToken = default);

    Task<bool> DeactivateAsync(int id, CancellationToken cancellationToken = default);
}
