namespace CommerceCore.Api.Dtos.Customers.Addresses;

/// <summary>
/// Output representation of a customer address.
/// </summary>
public class AddressResponse
{
    public int Id { get; set; }

    public string Label { get; set; } = string.Empty;

    public string Street { get; set; } = string.Empty;

    public string City { get; set; } = string.Empty;

    public string State { get; set; } = string.Empty;

    public string PostalCode { get; set; } = string.Empty;

    public string Country { get; set; } = string.Empty;

    public bool IsDefault { get; set; }
}