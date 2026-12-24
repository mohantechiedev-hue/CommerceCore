using Amazon.S3;
using Amazon.S3.Model;

namespace CommerceCore.Api.Services;

public sealed class AmazonR2ObjectClient : IR2ObjectClient
{
    private readonly IAmazonS3 _client;

    public AmazonR2ObjectClient(IAmazonS3 client) => _client = client;

    public Task PutAsync(string bucket, string key, Stream content, string contentType, CancellationToken cancellationToken) =>
        _client.PutObjectAsync(new PutObjectRequest
        {
            BucketName = bucket,
            Key = key,
            InputStream = content,
            ContentType = contentType,
            AutoCloseStream = false
        }, cancellationToken);

    public Task DeleteAsync(string bucket, string key, CancellationToken cancellationToken) =>
        _client.DeleteObjectAsync(new DeleteObjectRequest { BucketName = bucket, Key = key }, cancellationToken);
}
