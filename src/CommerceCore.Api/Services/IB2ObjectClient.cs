namespace CommerceCore.Api.Services;

public interface IB2ObjectClient
{
    Task PutAsync(string bucket, string key, Stream content, string contentType, CancellationToken cancellationToken);
    Task DeleteAsync(string bucket, string key, CancellationToken cancellationToken);
    string CreateGetUrl(string bucket, string key, TimeSpan lifetime);
}
