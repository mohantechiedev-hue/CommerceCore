namespace CommerceCore.Api.Exceptions;

/// <summary>
/// Thrown when attempting to checkout with an empty cart.
/// </summary>
public class CartEmptyException : Exception
{
    public CartEmptyException()
        : base("Cannot create an order from an empty cart.")
    {
    }
}