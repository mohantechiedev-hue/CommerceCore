using CommerceCore.Api.Data;
using CommerceCore.Api.Models;
using CommerceCore.Api.Services;
using CommerceCore.Api.Tests.Infrastructure;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;

namespace CommerceCore.Api.Tests.Products;

public sealed class ProductImageServiceTests : IClassFixture<ApiFactory>
{
    private static readonly byte[] Png = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 1];
    private readonly ApiFactory _factory;
    private readonly List<IServiceScope> _scopes = [];

    public ProductImageServiceTests(ApiFactory factory) => _factory = factory;

    private sealed class FakeStorage : IProductImageStorage
    {
        public List<string> PutKeys { get; } = [];
        public List<string> DeleteKeys { get; } = [];
        public bool FailPut { get; set; }
        public bool FailDelete { get; set; }
        public string GetPublicUrl(string key) => $"https://test.invalid/{key}";
        public Task PutAsync(string key, Stream content, string contentType, CancellationToken cancellationToken = default)
        {
            cancellationToken.ThrowIfCancellationRequested();
            if (FailPut) throw new IOException("fake upload failure");
            PutKeys.Add(key);
            return Task.CompletedTask;
        }
        public Task DeleteAsync(string key, CancellationToken cancellationToken = default)
        {
            cancellationToken.ThrowIfCancellationRequested();
            DeleteKeys.Add(key);
            if (FailDelete) throw new IOException("fake delete failure");
            return Task.CompletedTask;
        }
    }

    private sealed class FailingAppDbContext(
        DbContextOptions options,
        DatabaseProvider provider) : AppDbContext(options)
    {
        protected override DatabaseProvider Provider => provider;

        public override Task<int> SaveChangesAsync(CancellationToken cancellationToken = default) =>
            throw new InvalidOperationException("simulated database save failure");
    }

    private static FormFile Image(byte[] bytes, string name = "image.png")
    {
        var stream = new MemoryStream(bytes);
        return new FormFile(stream, 0, bytes.Length, "file", name) { Headers = new HeaderDictionary(), ContentType = "image/png" };
    }

    private async Task<(AppDbContext Db, Product Product)> CreateProductAsync()
    {
        var scope = _factory.Services.CreateScope();
        _scopes.Add(scope);
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var category = new Category { Name = $"Test-{Guid.NewGuid():N}" };
        var product = new Product { Name = "Image test", Sku = $"IMG-{Guid.NewGuid():N}", Price = 1, StockQuantity = 1, Category = category, IsActive = true, CreatedAtUtc = DateTime.UtcNow };
        db.Products.Add(product);
        await db.SaveChangesAsync();
        return (db, product);
    }

    private async Task<ProductImageService> CreateServiceAsync(AppDbContext db, FakeStorage storage)
    {
        var scope = _factory.Services.CreateScope();
        _scopes.Add(scope);
        var productService = scope.ServiceProvider.GetRequiredService<IProductService>();
        return new ProductImageService(db, productService, storage, NullLogger<ProductImageService>.Instance);
    }

    [Fact]
    public async Task Upload_UsesFakeStorageAndPersistsGeneratedKey()
    {
        var (db, product) = await CreateProductAsync();
        var storage = new FakeStorage();
        var service = await CreateServiceAsync(db, storage);
        var result = await service.SetImageAsync(product.Id, Image(Png));
        Assert.NotNull(result);
        var key = Assert.Single(storage.PutKeys);
        Assert.StartsWith("products/", key);
        Assert.EndsWith(".png", key);
        Assert.Equal(key, (await db.Products.FindAsync(product.Id))!.ImageFileName);
    }

    [Fact]
    public async Task Replacement_DeletesOldKeyAfterNewUpload()
    {
        var (db, product) = await CreateProductAsync();
        var storage = new FakeStorage();
        var service = await CreateServiceAsync(db, storage);
        await service.SetImageAsync(product.Id, Image(Png));
        var oldKey = storage.PutKeys[0];
        await service.SetImageAsync(product.Id, Image(Png));
        Assert.Equal(2, storage.PutKeys.Count);
        Assert.Equal(oldKey, Assert.Single(storage.DeleteKeys));
    }

    [Fact]
    public async Task DatabaseSaveFailure_CleansNewObjectAndKeepsExistingObject()
    {
        var (db, product) = await CreateProductAsync();
        var storage = new FakeStorage();
        var service = await CreateServiceAsync(db, storage);
        await service.SetImageAsync(product.Id, Image(Png));
        var oldKey = storage.PutKeys[0];

        var failingOptions = new DbContextOptionsBuilder();
        TestDatabaseSettings.ConfigureOptions(failingOptions, db.Database.GetConnectionString()!);
        await using var failingDb = new FailingAppDbContext(
            failingOptions.Options,
            TestDatabaseSettings.Provider);
        var failingService = await CreateServiceAsync(failingDb, storage);

        await Assert.ThrowsAsync<InvalidOperationException>(() => failingService.SetImageAsync(product.Id, Image(Png)));
        Assert.Equal(2, storage.PutKeys.Count);
        Assert.Equal(oldKey, (await db.Products.AsNoTracking().SingleAsync(p => p.Id == product.Id)).ImageFileName);
        var newKey = storage.PutKeys[1];
        Assert.Contains(newKey, storage.DeleteKeys);
        Assert.DoesNotContain(oldKey, storage.DeleteKeys);
    }

    [Fact]
    public async Task DatabaseSaveFailure_WhenCleanupFails_PropagatesOriginalSaveFailure()
    {
        var (db, product) = await CreateProductAsync();
        var storage = new FakeStorage();
        var service = await CreateServiceAsync(db, storage);
        storage.FailDelete = true;
        var failingOptions = new DbContextOptionsBuilder();
        TestDatabaseSettings.ConfigureOptions(failingOptions, db.Database.GetConnectionString()!);
        await using var failingDb = new FailingAppDbContext(
            failingOptions.Options,
            TestDatabaseSettings.Provider);
        var failingService = await CreateServiceAsync(failingDb, storage);
        var exception = await Assert.ThrowsAsync<InvalidOperationException>(() => failingService.SetImageAsync(product.Id, Image(Png)));
        Assert.Equal("simulated database save failure", exception.Message);
    }

    [Fact]
    public async Task Delete_RemovesReferenceAndCallsStorage()
    {
        var (db, product) = await CreateProductAsync();
        var storage = new FakeStorage();
        var service = await CreateServiceAsync(db, storage);
        await service.SetImageAsync(product.Id, Image(Png));
        var key = storage.PutKeys[0];
        await service.DeleteImageAsync(product.Id);
        Assert.Contains(key, storage.DeleteKeys);
        Assert.Null((await db.Products.FindAsync(product.Id))!.ImageFileName);
    }

    [Fact]
    public async Task DeleteStorageFailure_DoesNotRestoreDatabaseReference()
    {
        var (db, product) = await CreateProductAsync();
        var storage = new FakeStorage();
        var service = await CreateServiceAsync(db, storage);
        await service.SetImageAsync(product.Id, Image(Png));
        storage.FailDelete = true;
        await service.DeleteImageAsync(product.Id);
        Assert.Null((await db.Products.FindAsync(product.Id))!.ImageFileName);
    }

    [Fact]
    public async Task InvalidAndOversizedImagesAreRejectedBeforeStorage()
    {
        var (db, product) = await CreateProductAsync();
        var storage = new FakeStorage();
        var service = await CreateServiceAsync(db, storage);
        await Assert.ThrowsAsync<CommerceCore.Api.Exceptions.InvalidProductImageException>(() => service.SetImageAsync(product.Id, Image("not image"u8.ToArray(), "x.svg")));
        await Assert.ThrowsAsync<CommerceCore.Api.Exceptions.InvalidProductImageException>(() => service.SetImageAsync(product.Id, Image(new byte[ProductImageOptions.MaxFileSizeBytes + 1])));
        Assert.Empty(storage.PutKeys);
    }

    [Fact]
    public async Task UploadFailureAndCancellationArePropagated()
    {
        var (db, product) = await CreateProductAsync();
        var storage = new FakeStorage { FailPut = true };
        var service = await CreateServiceAsync(db, storage);
        await Assert.ThrowsAsync<IOException>(() => service.SetImageAsync(product.Id, Image(Png)));
        using var cts = new CancellationTokenSource();
        cts.Cancel();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => service.SetImageAsync(product.Id, Image(Png), cts.Token));
    }
}
