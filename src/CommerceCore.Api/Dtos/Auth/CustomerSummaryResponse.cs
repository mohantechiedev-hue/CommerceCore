namespace CommerceCore.Api.Dtos.Auth;

/// <summary>
/// Safe summary of a customer returned alongside an access token.
/// It contains no password hash and no internal fields.
/// </summary>
public class CustomerSummaryResponse
{
    public int Id { get; set; }

    public string Email { get; set; } = string.Empty;

    public string FirstName { get; set; } = string.Empty;

    public string LastName { get; set; } = string.Empty;

    public string Role { get; set; } = string.Empty;
}
