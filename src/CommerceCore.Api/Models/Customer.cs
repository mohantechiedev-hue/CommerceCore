namespace CommerceCore.Api.Models;

/// <summary>
/// A customer. Mapped to the [Customers] table.
/// Never returned directly from the API — use CustomerResponse DTO.
/// </summary>
public class Customer
{
    public int Id { get; set; }

    public string Email { get; set; } = string.Empty;

    public string FirstName { get; set; } = string.Empty;

    public string LastName { get; set; } = string.Empty;

    public string? Phone { get; set; }

    public bool IsActive { get; set; } = true;

    public DateTime CreatedAtUtc { get; set; }

    // Navigation property
    public ICollection<Address> Addresses { get; set; } = new List<Address>();
}