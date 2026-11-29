namespace CommerceCore.Api.Exceptions;

/// <summary>
/// Thrown when a product SKU is already used by another active product.
/// The controller translates this into an HTTP 409 Conflict response.
/// </summary>
public class DuplicateProductSkuException : Exception
{
    public DuplicateProductSkuException(string sku)
        : base($"An active product with SKU '{sku}' already exists.")
    {
        Sku = sku;
    }

    public string Sku { get; }
}