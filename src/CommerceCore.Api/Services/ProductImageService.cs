using CommerceCore.Api.Data;
using CommerceCore.Api.Dtos.Products;
using CommerceCore.Api.Exceptions;
using Microsoft.EntityFrameworkCore;

namespace CommerceCore.Api.Services;

public class ProductImageService : IProductImageService
{
    private static readonly byte[] PngSignature = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];
    private readonly AppDbContext _db;
    private readonly IProductService _productService;
    private readonly IProductImageStorage _storage;
    private readonly ILogger<ProductImageService> _logger;

    public ProductImageService(AppDbContext db, IProductService productService, IProductImageStorage storage, ILogger<ProductImageService> logger)
    {
        _db = db;
        _productService = productService;
        _storage = storage;
        _logger = logger;
    }

    public async Task<ProductResponse?> SetImageAsync(int productId, IFormFile file, CancellationToken cancellationToken = default)
    {
        var product = await _db.Products.FirstOrDefaultAsync(p => p.Id == productId && p.IsActive, cancellationToken);
        if (product is null) return null;

        var (extension, contentType) = await ValidateAndDetectTypeAsync(file, cancellationToken);
        var objectKey = $"{ProductImageOptions.FolderName}/{Guid.NewGuid():N}{extension}";
        var previousKey = product.ImageFileName;

        await using (var content = file.OpenReadStream())
        {
            await _storage.PutAsync(objectKey, content, contentType, cancellationToken);
        }

        try
        {
            product.ImageFileName = objectKey;
            await _db.SaveChangesAsync(cancellationToken);
        }
        catch
        {
            await TryDeleteAsync(objectKey, "new image after database failure", cancellationToken);
            throw;
        }

        if (!string.IsNullOrWhiteSpace(previousKey))
            await TryDeleteAsync(previousKey, "replaced image", cancellationToken);

        return await _productService.GetByIdAsync(productId, cancellationToken);
    }

    public async Task<ProductResponse?> DeleteImageAsync(int productId, CancellationToken cancellationToken = default)
    {
        var product = await _db.Products.FirstOrDefaultAsync(p => p.Id == productId && p.IsActive, cancellationToken);
        if (product is null) return null;
        var previousKey = product.ImageFileName;
        if (string.IsNullOrWhiteSpace(previousKey)) return await _productService.GetByIdAsync(productId, cancellationToken);

        product.ImageFileName = null;
        await _db.SaveChangesAsync(cancellationToken);
        await TryDeleteAsync(previousKey, "deleted image", cancellationToken);
        return await _productService.GetByIdAsync(productId, cancellationToken);
    }

    private async Task TryDeleteAsync(string objectKey, string reason, CancellationToken cancellationToken)
    {
        try
        {
            await _storage.DeleteAsync(objectKey, cancellationToken);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            _logger.LogError(ex, "Could not delete product image object {ObjectKey} during {Reason}; reconciliation is required.", objectKey, reason);
        }
    }

    private static async Task<(string Extension, string ContentType)> ValidateAndDetectTypeAsync(IFormFile file, CancellationToken cancellationToken)
    {
        if (file.Length == 0) throw new InvalidProductImageException("The uploaded image is empty.");
        if (file.Length > ProductImageOptions.MaxFileSizeBytes) throw new InvalidProductImageException("Image must be 5 MB or smaller.");
        var header = new byte[12];
        var read = 0;
        await using var stream = file.OpenReadStream();
        while (read < header.Length)
        {
            var chunk = await stream.ReadAsync(header.AsMemory(read, header.Length - read), cancellationToken);
            if (chunk == 0) break;
            read += chunk;
        }
        if (read >= 3 && header[0] == 0xFF && header[1] == 0xD8 && header[2] == 0xFF) return (".jpg", "image/jpeg");
        if (read >= 8 && header[..8].SequenceEqual(PngSignature)) return (".png", "image/png");
        if (read >= 12 && header[..4].SequenceEqual("RIFF"u8) && header.AsSpan(8, 4).SequenceEqual("WEBP"u8)) return (".webp", "image/webp");
        throw new InvalidProductImageException("Only JPEG, PNG or WebP images are allowed.");
    }
}
