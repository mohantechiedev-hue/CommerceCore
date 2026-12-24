using CommerceCore.Api.Dtos.Products;

namespace CommerceCore.Api.Services;

/// <summary>
/// Storage and validation of product images. Separate from
/// <see cref="IProductService"/> so catalogue rules and file handling stay
/// easy to read and test.
/// </summary>
public interface IProductImageService
{
    /// <summary>
    /// Validates and stores a new image, replacing any existing one.
    /// Returns null when the product does not exist or is inactive.
    /// </summary>
    Task<ProductResponse?> SetImageAsync(
        int productId,
        IFormFile file,
        CancellationToken cancellationToken = default);

    /// <summary>
    /// Removes the stored image and clears the database field.
    /// Returns null when the product does not exist or is inactive.
    /// </summary>
    Task<ProductResponse?> DeleteImageAsync(
        int productId,
        CancellationToken cancellationToken = default);
}
