using Microsoft.Extensions.Options;

namespace CommerceCore.Api.Services;

public sealed class LocalProductImageStorage : IProductImageStorage
{
    private readonly IWebHostEnvironment _environment;
    private readonly ProductImageOptions _imageOptions;
    private readonly ProductImageStorageOptions _storageOptions;
    private readonly ILogger<LocalProductImageStorage> _logger;

    public LocalProductImageStorage(
        IWebHostEnvironment environment,
        IOptions<ProductImageOptions> imageOptions,
        IOptions<ProductImageStorageOptions> storageOptions,
        ILogger<LocalProductImageStorage> logger)
    {
        _environment = environment;
        _imageOptions = imageOptions.Value;
        _storageOptions = storageOptions.Value;
        _logger = logger;
    }

    public async Task PutAsync(string objectKey, Stream content, string contentType, CancellationToken cancellationToken = default)
    {
        var path = GetPath(objectKey);
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        await using var output = new FileStream(path, FileMode.CreateNew, FileAccess.Write, FileShare.None, 81920, true);
        await content.CopyToAsync(output, cancellationToken);
    }

    public Task DeleteAsync(string objectKey, CancellationToken cancellationToken = default)
    {
        var path = GetPath(objectKey);
        try
        {
            if (File.Exists(path)) File.Delete(path);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            _logger.LogWarning(ex, "Could not delete product image object {ObjectKey}.", objectKey);
        }
        return Task.CompletedTask;
    }

    public string GetPublicUrl(string objectKey) => CombineUrl(_storageOptions.PublicBaseUrl, objectKey);

    private string GetPath(string objectKey)
    {
        var safeKey = ProductImageStorageKey.Normalize(objectKey);
        var root = ProductImagePaths.ResolveRoot(_environment.ContentRootPath, _imageOptions);
        var full = Path.GetFullPath(Path.Combine(root, safeKey.Replace('/', Path.DirectorySeparatorChar)));
        if (!full.StartsWith(root + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException("Stored image key escapes the image root.");
        return full;
    }

    internal static string CombineUrl(string baseUrl, string key) =>
        $"{baseUrl.TrimEnd('/')}/{ProductImageStorageKey.Normalize(key)}";
}

internal static class ProductImageStorageKey
{
    public static string Validate(string key)
    {
        var normalized = Normalize(key);
        if (!normalized.StartsWith(ProductImageOptions.FolderName + "/", StringComparison.Ordinal))
            throw new InvalidOperationException("Stored image key is outside the products prefix.");
        return normalized;
    }

    public static string Normalize(string key)
    {
        if (string.IsNullOrWhiteSpace(key) || key.StartsWith('/') || key.Contains("..", StringComparison.Ordinal) || key.Any(char.IsControl))
            throw new InvalidOperationException("Stored image key is invalid.");
        var normalized = key.Replace('\\', '/').TrimStart('/');
        return normalized.Contains('/', StringComparison.Ordinal)
            ? normalized
            : $"{ProductImageOptions.FolderName}/{normalized}";
    }
}
