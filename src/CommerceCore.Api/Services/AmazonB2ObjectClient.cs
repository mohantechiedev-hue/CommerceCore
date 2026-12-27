using Amazon.S3;
using Amazon.S3.Model;

namespace CommerceCore.Api.Services;

/// <summary>Backblaze B2 adapter over its S3-compatible API.</summary>
public sealed class AmazonB2ObjectClient : IB2ObjectClient
{
    private readonly IAmazonS3 _client;

    public AmazonB2ObjectClient(IAmazonS3 client) => _client = client;

    public async Task PutAsync(
        string bucket,
        string key,
        Stream content,
        string contentType,
        CancellationToken cancellationToken)
    {
        // Backblaze B2 is stricter than Amazon S3 about streamed/chunked
        // PutObject requests. Buffering gives the SDK a seekable stream and an
        // exact length, while disabling chunk encoding keeps the signed request
        // a conventional fixed-length HTTPS PUT. Payload signing and checksum
        // validation remain enabled by the SDK defaults.
        await using var bufferedContent = new MemoryStream();
        await content.CopyToAsync(bufferedContent, cancellationToken);
        bufferedContent.Position = 0;

        var request = new PutObjectRequest
        {
            BucketName = bucket,
            Key = key,
            InputStream = bufferedContent,
            ContentType = contentType,
            UseChunkEncoding = false,
            AutoCloseStream = false
        };
        request.Headers.ContentLength = bufferedContent.Length;

        await _client.PutObjectAsync(request, cancellationToken);
    }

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
