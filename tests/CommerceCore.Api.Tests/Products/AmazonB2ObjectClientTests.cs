using Amazon.S3;
using Amazon.S3.Model;
using CommerceCore.Api.Services;

namespace CommerceCore.Api.Tests.Products;

public sealed class AmazonB2ObjectClientTests
{
    private sealed class CapturingS3Client : AmazonS3Client
    {
        public PutObjectRequest? Request { get; private set; }
        public byte[] UploadedBytes { get; private set; } = [];

        public CapturingS3Client() : base(new AmazonS3Config { ServiceURL = "https://example.invalid" })
        {
        }

        public override Task<PutObjectResponse> PutObjectAsync(
            PutObjectRequest request,
            CancellationToken cancellationToken = default)
        {
            Request = request;
            using var copy = new MemoryStream();
            request.InputStream.CopyTo(copy);
            UploadedBytes = copy.ToArray();
            return Task.FromResult(new PutObjectResponse());
        }
    }

    [Fact]
    public async Task Put_BuffersStreamSetsExactLengthAndDisablesChunkEncoding()
    {
        var client = new CapturingS3Client();
        var adapter = new AmazonB2ObjectClient(client);
        await using var source = new MemoryStream([1, 2, 3, 4]);

        await adapter.PutAsync("bucket", "products/a.png", source, "image/png", CancellationToken.None);

        var request = client.Request;
        Assert.NotNull(request);
        Assert.Equal(4L, request.Headers.ContentLength);
        Assert.False(request.UseChunkEncoding);
        Assert.Equal("bucket", request.BucketName);
        Assert.Equal("products/a.png", request.Key);
        Assert.Equal("image/png", request.ContentType);
        Assert.Equal([1, 2, 3, 4], client.UploadedBytes);
    }

    [Fact]
    public async Task Put_CancellationDuringBufferingIsPropagated()
    {
        var client = new CapturingS3Client();
        var adapter = new AmazonB2ObjectClient(client);
        using var cancellation = new CancellationTokenSource();
        cancellation.Cancel();

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() =>
            adapter.PutAsync("bucket", "products/a.png", new MemoryStream([1]), "image/png", cancellation.Token));
        Assert.Null(client.Request);
    }
}
