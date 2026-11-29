namespace CommerceCore.Api.Dtos.Categories;

/// <summary>
/// What the API returns for a category. Keeping a separate DTO means the
/// database entity can change without breaking the public API contract.
/// </summary>
public class CategoryResponse
{
    public int Id { get; init; }

    public string Name { get; init; } = string.Empty;

    public string? Description { get; init; }

    public bool IsActive { get; init; }
}
