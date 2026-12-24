namespace CommerceCore.Api.Dtos.Admin;

/// <summary>
/// Customer representation for the admin customer list.
/// Excludes sensitive fields and addresses to keep the list light.
/// </summary>
public class AdminCustomerListItemResponse
{
    public int Id { get; set; }

    public string Email { get; set; } = string.Empty;

    public string FirstName { get; set; } = string.Empty;

    public string LastName { get; set; } = string.Empty;

    public string? Phone { get; set; }

    public string Role { get; set; } = string.Empty;

    public bool IsActive { get; set; }

    public DateTime CreatedAtUtc { get; set; }
}