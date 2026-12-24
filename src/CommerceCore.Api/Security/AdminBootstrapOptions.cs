namespace CommerceCore.Api.Security;

/// <summary>
/// One-time bootstrap settings for creating the first admin account.
/// Bound from the "AdminBootstrap" configuration section.
/// </summary>
public class AdminBootstrapOptions
{
    /// <summary>Configuration section name.</summary>
    public const string SectionName = "AdminBootstrap";

    /// <summary>Email of the admin to create. Required if bootstrap is enabled.</summary>
    public string Email { get; set; } = string.Empty;

    /// <summary>Password for the admin. Must meet strength requirements.</summary>
    public string Password { get; set; } = string.Empty;
}