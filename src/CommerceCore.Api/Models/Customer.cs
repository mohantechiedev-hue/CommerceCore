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

    /// <summary>
    /// The hashed password. Never returned by the API and never logged.
    /// <para>
    /// Nullable on purpose: customers created before the auth module existed
    /// are still valid records. They simply cannot log in until an
    /// administrator sets a password for them.
    /// </para>
    /// </summary>
    public string? PasswordHash { get; set; }

    /// <summary>
    /// Authorization role: "Customer", "Staff" or "Admin".
    /// Public registration always writes "Customer"; only trusted code
    /// (an administrator or a database operator) may change it.
    /// </summary>
    public string Role { get; set; } = "Customer";

    public bool IsActive { get; set; } = true;

    public DateTime CreatedAtUtc { get; set; }

    // Navigation properties
    public ICollection<Address> Addresses { get; set; } = new List<Address>();

    public ICollection<RefreshToken> RefreshTokens { get; set; } = new List<RefreshToken>();
}