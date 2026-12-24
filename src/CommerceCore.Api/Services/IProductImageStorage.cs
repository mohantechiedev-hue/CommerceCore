namespace CommerceCore.Api.Services;

/// <summary>Provider-independent operations for product image objects.</summary>
public interface IProductImageStorage
{
    Task PutAsync(string objectKey, Stream content, string contentType, CancellationToken cancellationToken = default);
    Task DeleteAsync(string objectKey, CancellationToken cancellationToken = default);
    string GetPublicUrl(string objectKey);
}
