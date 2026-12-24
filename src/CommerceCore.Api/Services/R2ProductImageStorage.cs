using Amazon.S3;
using Amazon.S3.Model;
using Microsoft.Extensions.Options;

namespace CommerceCore.Api.Services;

public sealed class R2ProductImageStorage : IProductImageStorage
{
    private readonly IR2ObjectClient _client;
    private readonly ProductImageStorageOptions _options;
    private readonly ILogger<R2ProductImageStorage> _logger;

    public R2ProductImageStorage(IR2ObjectClient client, IOptions<ProductImageStorageOptions> options, ILogger<R2ProductImageStorage> logger)
    {
        _client = client;
        _options = options.Value;
        _logger = logger;
    }

    public async Task PutAsync(string objectKey, Stream content, string contentType, CancellationToken cancellationToken = default)
    {
        var key = ProductImageStorageKey.Normalize(objectKey);
        await ExecuteWithRetryAsync(
            () => _client.PutAsync(_options.R2BucketName, key, content, contentType, cancellationToken), cancellationToken);
    }

    public async Task DeleteAsync(string objectKey, CancellationToken cancellationToken = default)
    {
        var key = ProductImageStorageKey.Normalize(objectKey);
        await ExecuteWithRetryAsync(
            () => _client.DeleteAsync(_options.R2BucketName, key, cancellationToken), cancellationToken);
    }

    public string GetPublicUrl(string objectKey) => LocalProductImageStorage.CombineUrl(_options.PublicBaseUrl, objectKey);

    private async Task ExecuteWithRetryAsync(Func<Task> operation, CancellationToken cancellationToken)
    {
        const int maxAttempts = 3;
        for (var attempt = 1; ; attempt++)
        {
            try
            {
                await operation();
                return;
            }
            catch (AmazonS3Exception ex) when (attempt < maxAttempts && ((int)ex.StatusCode >= 500 || ex.StatusCode == System.Net.HttpStatusCode.RequestTimeout))
            {
                _logger.LogWarning(ex, "Transient product image storage failure; retry attempt {Attempt}.", attempt + 1);
                await Task.Delay(TimeSpan.FromMilliseconds(200 * attempt), cancellationToken);
            }
        }
    }
}
