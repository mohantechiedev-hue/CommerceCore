namespace CommerceCore.Api.Models;

/// <summary>
/// A product in the catalogue. Mapped to the [Products] table.
/// Never returned directly from the API — use ProductResponse DTO.
/// </summary>
public class Product
{
    public int Id { get; set; }

    public string Name { get; set; } = string.Empty;

    public string? Description { get; set; }

    public string Sku { get; set; } = string.Empty;

    public decimal Price { get; set; }

    public int StockQuantity { get; set; }

    public int CategoryId { get; set; }

    public Category Category { get; set; } = null!;

    /// <summary>
    /// File name of the product image inside the configured upload folder.
    /// Null means the product has no image. Only a generated name is ever
    /// stored here, never a client-supplied path.
    /// </summary>
    public string? ImageFileName { get; set; }

    public bool IsActive { get; set; } = true;

    public DateTime CreatedAtUtc { get; set; }
}