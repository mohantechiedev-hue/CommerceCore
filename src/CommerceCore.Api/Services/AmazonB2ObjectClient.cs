using Amazon.S3;
using Amazon.S3.Model;

namespace CommerceCore.Api.Services;

/// <summary>Backblaze B2 adapter over its S3-compatible API.</summary>
public sealed class AmazonB2ObjectClient : IB2ObjectClient
{
    private readonly IAmazonS3 _client;

    public AmazonB2ObjectClient(IAmazonS3 client) => _client = client;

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

    public string CreateGetUrl(string bucket, string key, TimeSpan lifetime) =>
        _client.GetPreSignedURL(new GetPreSignedUrlRequest
        {
            BucketName = bucket,
            Key = key,
            Verb = HttpVerb.GET,
            Expires = DateTime.UtcNow.Add(lifetime)
        });
}
