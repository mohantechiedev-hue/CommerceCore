namespace CommerceCore.Api.Services;

public interface IR2ObjectClient
{
    Task PutAsync(string bucket, string key, Stream content, string contentType, CancellationToken cancellationToken);
    Task DeleteAsync(string bucket, string key, CancellationToken cancellationToken);
}
