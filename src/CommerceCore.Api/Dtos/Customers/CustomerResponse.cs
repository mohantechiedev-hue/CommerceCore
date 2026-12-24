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

    /// <summary>
    /// Authorization role: "Customer" or "Admin".
    /// <para>
    /// Read-only and informational. The admin UI uses it to keep the
    /// deactivate action off admin accounts; the backend still enforces the
    /// rule and remains authoritative.
    /// </para>
    /// </summary>
    public string Role { get; set; } = string.Empty;

    public bool IsActive { get; set; }

    public DateTime CreatedAtUtc { get; set; }

    public IReadOnlyList<AddressResponse> Addresses { get; set; } = [];
}