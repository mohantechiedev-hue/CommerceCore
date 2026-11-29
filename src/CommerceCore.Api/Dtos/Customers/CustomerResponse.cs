using CommerceCore.Api.Dtos.Customers.Addresses;

namespace CommerceCore.Api.Dtos.Customers;

/// <summary>
/// Output representation of a customer, including their addresses.
/// </summary>
public class CustomerResponse
{
    public int Id { get; set; }

    public string Email { get; set; } = string.Empty;

    public string FirstName { get; set; } = string.Empty;

    public string LastName { get; set; } = string.Empty;

    public string? Phone { get; set; }

    public bool IsActive { get; set; }

    public DateTime CreatedAtUtc { get; set; }

    public IReadOnlyList<AddressResponse> Addresses { get; set; } = [];
}