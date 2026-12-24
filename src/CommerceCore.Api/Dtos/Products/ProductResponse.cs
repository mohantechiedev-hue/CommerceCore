namespace CommerceCore.Api.Dtos.Products;

/// <summary>
/// What the API returns for a product. Keeping a separate DTO means the
/// database entity can change without breaking the public API contract.
/// </summary>
public class ProductResponse
{
    public int Id { get; init; }

    public string Name { get; init; } = string.Empty;

    public string? Description { get; init; }

    public string Sku { get; init; } = string.Empty;

    public decimal Price { get; init; }

    public int StockQuantity { get; init; }

    public int CategoryId { get; init; }

    public string CategoryName { get; init; } = string.Empty;

    /// <summary>
    /// Public, root-relative URL of the product image, or null when the
    /// product has none. Example: "/uploads/products/{guid}.png".
    /// </summary>
    public string? ImageUrl { get; init; }

    public bool IsActive { get; init; }

    public DateTime CreatedAtUtc { get; init; }
}