namespace CommerceCore.Api.Models;

/// <summary>
/// A customer address. Mapped to the [Addresses] table.
/// Never returned directly from the API — use AddressResponse DTO.
/// </summary>
public class Address
{
    public int Id { get; set; }

    public int CustomerId { get; set; }

    public string Label { get; set; } = string.Empty;

    public string Street { get; set; } = string.Empty;

    public string City { get; set; } = string.Empty;

    public string State { get; set; } = string.Empty;

    public string PostalCode { get; set; } = string.Empty;

    public string Country { get; set; } = "India";

    public bool IsDefault { get; set; } = false;

    public DateTime CreatedAtUtc { get; set; }

    // Navigation property
    public Customer Customer { get; set; } = null!;
}