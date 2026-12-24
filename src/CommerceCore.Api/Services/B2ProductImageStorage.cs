using Amazon.S3;
using Microsoft.Extensions.Options;

namespace CommerceCore.Api.Services;

public sealed class B2ProductImageStorage : IProductImageStorage
{
    private const int MaxAttempts = 3;
    private readonly IB2ObjectClient _client;
    private readonly ProductImageStorageOptions _options;
    private readonly ILogger<B2ProductImageStorage> _logger;

    public B2ProductImageStorage(
        IB2ObjectClient client,
        IOptions<ProductImageStorageOptions> options,
        ILogger<B2ProductImageStorage> logger)
    {
        _client = client;
        _options = options.Value;
        _logger = logger;
    }

    public async Task PutAsync(string objectKey, Stream content, string contentType, CancellationToken cancellationToken = default)
    {
        var key = PrefixKey(objectKey);
        await ExecuteWithRetryAsync(
            () => _client.PutAsync(_options.B2BucketName, key, content, contentType, cancellationToken),
            cancellationToken);
    }

    public async Task DeleteAsync(string objectKey, CancellationToken cancellationToken = default)
    {
        var key = PrefixKey(objectKey);
        await ExecuteWithRetryAsync(
            () => _client.DeleteAsync(_options.B2BucketName, key, cancellationToken),
            cancellationToken);
    }

    public string GetPublicUrl(string objectKey)
    {
        var key = PrefixKey(objectKey);
        return _client.CreateGetUrl(_options.B2BucketName, key, TimeSpan.FromMinutes(_options.B2UrlExpiryMinutes));
    }

    private string PrefixKey(string objectKey)
    {
        var normalized = ProductImageStorageKey.Validate(objectKey);
        var configuredPrefix = _options.B2KeyPrefix.Trim().Trim('/');
        if (!string.IsNullOrWhiteSpace(configuredPrefix) &&
            !configuredPrefix.Equals(ProductImageOptions.FolderName, StringComparison.Ordinal))
        {
            throw new InvalidOperationException("B2 product image keys must use the products prefix.");
        }

        return normalized;
    }

    private static bool IsTransient(AmazonS3Exception exception) =>
        (int)exception.StatusCode >= 500 ||
        exception.StatusCode is System.Net.HttpStatusCode.RequestTimeout or System.Net.HttpStatusCode.TooManyRequests;

    private async Task ExecuteWithRetryAsync(Func<Task> operation, CancellationToken cancellationToken)
    {
        for (var attempt = 1; ; attempt++)
        {
            try
            {
                await operation();
                return;
            }
            catch (AmazonS3Exception ex) when (attempt < MaxAttempts && IsTransient(ex))
            {
                _logger.LogWarning(ex, "Transient B2 product image storage failure; retry attempt {Attempt}.", attempt + 1);
                await Task.Delay(TimeSpan.FromMilliseconds(200 * attempt), cancellationToken);
            }
        }
    }
}
