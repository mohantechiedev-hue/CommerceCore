namespace CommerceCore.Api.Exceptions;

/// <summary>
/// Thrown when attempting to add an inactive product to the cart.
/// </summary>
public class ProductNotActiveException : Exception
{
    public int ProductId { get; }

    public ProductNotActiveException(int productId)
        : base($"Product {productId} is not active and cannot be added to the cart.")
    {
        ProductId = productId;
    }
}