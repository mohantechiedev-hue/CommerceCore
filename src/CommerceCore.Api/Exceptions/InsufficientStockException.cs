namespace CommerceCore.Api.Exceptions;

/// <summary>
/// Thrown when a cart operation would exceed the available stock for a product.
/// </summary>
public class InsufficientStockException : Exception
{
    public int ProductId { get; }
    public int RequestedQuantity { get; }
    public int AvailableStock { get; }

    public InsufficientStockException(int productId, int requestedQuantity, int availableStock)
        : base($"Product {productId} has only {availableStock} units in stock, but {requestedQuantity} were requested.")
    {
        ProductId = productId;
        RequestedQuantity = requestedQuantity;
        AvailableStock = availableStock;
    }
}