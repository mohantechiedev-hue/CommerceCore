namespace CommerceCore.Api.Exceptions;

/// <summary>
/// Thrown when checkout is attempted but the customer has no usable delivery
/// address (no address at all, or several addresses with no default and no
/// explicit selection).
/// </summary>
public class AddressRequiredException : Exception
{
    public AddressRequiredException()
        : base("A delivery address is required before placing an order.")
    {
    }

    public AddressRequiredException(string message)
        : base(message)
    {
    }
}
