using CommerceCore.Api.Services;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Amazon.S3;

namespace CommerceCore.Api.Tests.Products;

public class R2ProductImageStorageTests
{
    private sealed class FakeClient : IR2ObjectClient
    {
        public List<(string Bucket, string Key, string ContentType, byte[] Data)> Uploads { get; } = [];
        public List<(string Bucket, string Key)> Deletes { get; } = [];
        public Queue<Exception> Failures { get; } = [];

        public async Task PutAsync(string bucket, string key, Stream content, string contentType, CancellationToken cancellationToken)
        {
            cancellationToken.ThrowIfCancellationRequested();
            if (Failures.Count > 0) throw Failures.Dequeue();
            using var memory = new MemoryStream();
            await content.CopyToAsync(memory, cancellationToken);
            Uploads.Add((bucket, key, contentType, memory.ToArray()));
        }

        public Task DeleteAsync(string bucket, string key, CancellationToken cancellationToken)
        {
            cancellationToken.ThrowIfCancellationRequested();
            if (Failures.Count > 0) throw Failures.Dequeue();
            Deletes.Add((bucket, key));
            return Task.CompletedTask;
        }
    }

    private static R2ProductImageStorage Create(FakeClient client)
    {
        var options = Options.Create(new ProductImageStorageOptions
        {
            R2BucketName = "demo-images",
            PublicBaseUrl = "https://images.example.com"
        });
        return new R2ProductImageStorage(client, options, NullLogger<R2ProductImageStorage>.Instance);
    }

    [Fact]
    public async Task Put_UsesBucketKeyContentTypeAndBytes()
    {
        var client = new FakeClient();
        await Create(client).PutAsync("products/a.png", new MemoryStream([1, 2, 3]), "image/png");
        var upload = Assert.Single(client.Uploads);
        Assert.Equal("demo-images", upload.Bucket);
        Assert.Equal("products/a.png", upload.Key);
        Assert.Equal("image/png", upload.ContentType);
        Assert.Equal([1, 2, 3], upload.Data);
    }

    [Fact]
    public void PublicUrl_UsesConfiguredBaseUrl() =>
        Assert.Equal("https://images.example.com/products/a.png", Create(new FakeClient()).GetPublicUrl("products/a.png"));

    [Fact]
    public async Task Delete_UsesBucketAndKey()
    {
        var client = new FakeClient();
        await Create(client).DeleteAsync("products/a.png");
        Assert.Equal(("demo-images", "products/a.png"), Assert.Single(client.Deletes));
    }

    [Theory]
    [InlineData("")]
    [InlineData("../secret.png")]
    [InlineData("/products/a.png")]
    [InlineData("products/../a.png")]
    public async Task InvalidKey_IsRejected(string key) =>
        await Assert.ThrowsAsync<InvalidOperationException>(() => Create(new FakeClient()).DeleteAsync(key));

    [Fact]
    public async Task TransientFailures_AreRetried()
    {
        var client = new FakeClient();
        client.Failures.Enqueue(new AmazonS3Exception("temporary") { StatusCode = System.Net.HttpStatusCode.BadGateway });
        client.Failures.Enqueue(new AmazonS3Exception("temporary") { StatusCode = System.Net.HttpStatusCode.ServiceUnavailable });
        await Create(client).PutAsync("products/a.png", new MemoryStream([1]), "image/png");
        Assert.Single(client.Uploads);
    }

    [Fact]
    public async Task RetryExhaustion_ThrowsWithoutLeakingCredentials()
    {
        var client = new FakeClient();
        client.Failures.Enqueue(new AmazonS3Exception("secret-key-value") { StatusCode = System.Net.HttpStatusCode.ServiceUnavailable });
        client.Failures.Enqueue(new AmazonS3Exception("secret-key-value") { StatusCode = System.Net.HttpStatusCode.ServiceUnavailable });
        client.Failures.Enqueue(new AmazonS3Exception("secret-key-value") { StatusCode = System.Net.HttpStatusCode.ServiceUnavailable });
        var exception = await Assert.ThrowsAsync<AmazonS3Exception>(() => Create(client).PutAsync("products/a.png", new MemoryStream([1]), "image/png"));
        Assert.DoesNotContain("access", exception.Message, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task Cancellation_Propagates()
    {
        using var cts = new CancellationTokenSource();
        cts.Cancel();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => Create(new FakeClient()).PutAsync("products/a.png", new MemoryStream([1]), "image/png", cts.Token));
    }
}
