using Amazon.S3;
using CommerceCore.Api.Services;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace CommerceCore.Api.Tests.Products;

public sealed class B2ProductImageStorageTests
{
    private sealed class FakeClient : IB2ObjectClient
    {
        public List<(string Bucket, string Key, string ContentType, byte[] Data)> Uploads { get; } = [];
        public List<(string Bucket, string Key)> Deletes { get; } = [];
        public List<(string Bucket, string Key, TimeSpan Lifetime)> SignedUrls { get; } = [];
        public Queue<Exception> Failures { get; } = [];

        public async Task PutAsync(string bucket, string key, Stream content, string contentType, CancellationToken cancellationToken)
        {
            cancellationToken.ThrowIfCancellationRequested();
            ThrowFailureIfQueued();
            using var memory = new MemoryStream();
            await content.CopyToAsync(memory, cancellationToken);
            Uploads.Add((bucket, key, contentType, memory.ToArray()));
        }

        public Task DeleteAsync(string bucket, string key, CancellationToken cancellationToken)
        {
            cancellationToken.ThrowIfCancellationRequested();
            ThrowFailureIfQueued();
            Deletes.Add((bucket, key));
            return Task.CompletedTask;
        }

        public string CreateGetUrl(string bucket, string key, TimeSpan lifetime)
        {
            SignedUrls.Add((bucket, key, lifetime));
            return $"https://signed.example/{bucket}/{key}?expires={lifetime.TotalMinutes:0}";
        }

        private void ThrowFailureIfQueued()
        {
            if (Failures.Count > 0) throw Failures.Dequeue();
        }
    }

    private static B2ProductImageStorage Create(FakeClient client, int expiryMinutes = 15) =>
        new(client, Options.Create(new ProductImageStorageOptions
        {
            B2BucketName = "private-images",
            B2UrlExpiryMinutes = expiryMinutes,
            B2KeyPrefix = "products"
        }), NullLogger<B2ProductImageStorage>.Instance);

    [Fact]
    public async Task Put_UsesPrivateBucketProductsKeyContentTypeAndBytes()
    {
        var client = new FakeClient();
        await Create(client).PutAsync("products/a.png", new MemoryStream([1, 2, 3]), "image/png");
        var upload = Assert.Single(client.Uploads);
        Assert.Equal("private-images", upload.Bucket);
        Assert.Equal("products/a.png", upload.Key);
        Assert.Equal("image/png", upload.ContentType);
        Assert.Equal([1, 2, 3], upload.Data);
    }

    [Fact]
    public void GetPublicUrl_CreatesTemporarySignedUrlWithConfiguredExpiry()
    {
        var client = new FakeClient();
        var url = Create(client, 20).GetPublicUrl("products/a.png");
        Assert.Equal("https://signed.example/private-images/products/a.png?expires=20", url);
        Assert.Equal(("private-images", "products/a.png", TimeSpan.FromMinutes(20)), Assert.Single(client.SignedUrls));
    }

    [Fact]
    public async Task Delete_UsesPrivateBucketAndKey()
    {
        var client = new FakeClient();
        await Create(client).DeleteAsync("products/a.png");
        Assert.Equal(("private-images", "products/a.png"), Assert.Single(client.Deletes));
    }

    [Theory]
    [InlineData("")]
    [InlineData("../secret.png")]
    [InlineData("/products/a.png")]
    [InlineData("products/../a.png")]
    [InlineData("other/a.png")]
    public async Task InvalidKey_IsRejected(string key) =>
        await Assert.ThrowsAsync<InvalidOperationException>(() => Create(new FakeClient()).DeleteAsync(key));

    [Fact]
    public async Task TransientFailures_AreRetriedAndEventuallySucceed()
    {
        var client = new FakeClient();
        client.Failures.Enqueue(new AmazonS3Exception("temporary") { StatusCode = System.Net.HttpStatusCode.BadGateway });
        client.Failures.Enqueue(new AmazonS3Exception("temporary") { StatusCode = System.Net.HttpStatusCode.ServiceUnavailable });
        await Create(client).PutAsync("products/a.png", new MemoryStream([1]), "image/png");
        Assert.Single(client.Uploads);
    }

    [Fact]
    public async Task RetryExhaustion_ThrowsOriginalSafeException()
    {
        var client = new FakeClient();
        client.Failures.Enqueue(new AmazonS3Exception("temporary") { StatusCode = System.Net.HttpStatusCode.ServiceUnavailable });
        client.Failures.Enqueue(new AmazonS3Exception("temporary") { StatusCode = System.Net.HttpStatusCode.ServiceUnavailable });
        client.Failures.Enqueue(new AmazonS3Exception("temporary") { StatusCode = System.Net.HttpStatusCode.ServiceUnavailable });
        await Assert.ThrowsAsync<AmazonS3Exception>(() => Create(client).PutAsync("products/a.png", new MemoryStream([1]), "image/png"));
    }

    [Fact]
    public async Task Cancellation_Propagates()
    {
        using var cts = new CancellationTokenSource();
        cts.Cancel();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() =>
            Create(new FakeClient()).PutAsync("products/a.png", new MemoryStream([1]), "image/png", cts.Token));
    }
}
