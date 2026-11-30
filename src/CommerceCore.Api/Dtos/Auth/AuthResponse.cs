namespace CommerceCore.Api.Dtos.Auth;

/// <summary>
/// Result of a successful register or login call.
/// It deliberately contains only the access token and safe customer data.
/// </summary>
public class AuthResponse
{
    public string AccessToken { get; set; } = string.Empty;

    public string TokenType { get; set; } = "Bearer";

    /// <summary>Token lifetime in seconds (900 for a 15-minute token).</summary>
    public int ExpiresInSeconds { get; set; }

    public CustomerSummaryResponse Customer { get; set; } = new();
}
