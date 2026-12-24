namespace CommerceCore.Api.Exceptions;

/// <summary>
/// Thrown when the selected shipping address does not exist for the
/// authenticated customer. The message is intentionally generic so it never
/// reveals whether another customer owns the address.
/// </summary>
public class AddressNotFoundException : Exception
{
    public AddressNotFoundException()
        : base("The selected delivery address is not available.")
    {
    }
}
