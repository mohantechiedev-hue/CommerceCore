namespace CommerceCore.Api.Exceptions;

/// <summary>
/// Thrown when attempting to create or update a customer with an email
/// that already exists among active customers.
/// </summary>
public class DuplicateCustomerEmailException(string email) : Exception($"A customer with email '{email}' already exists.")
{
    public string Email { get; } = email;
}