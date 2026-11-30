namespace CommerceCore.Api.Exceptions;

/// <summary>
/// Thrown when a concurrent checkout request is detected for the same customer.
/// </summary>
public class DuplicateCheckoutException : Exception
{
    public DuplicateCheckoutException()
        : base("Another checkout is already in progress for this customer. Please try again.")
    {
    }
}