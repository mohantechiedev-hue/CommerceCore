namespace CommerceCore.Api.Security;

/// <summary>
/// Settings for resolving the client IP behind a hosting platform's edge.
/// <para>
/// The generic reverse-proxy path is <c>ForwardedHeaders:KnownProxies</c> /
/// <c>ForwardedHeaders:KnownNetworks</c>. Some platforms (for example Render,
/// whose edge is Cloudflare) do not publish a fixed proxy IP range but do set
/// a single edge-controlled header such as <c>CF-Connecting-IP</c>. That header
/// is only trusted when <see cref="TrustedHeader"/> is explicitly configured;
/// the secure default is empty, meaning no edge header is trusted.
/// </para>
/// </summary>
public class ClientIpOptions
{
    /// <summary>Configuration section name.</summary>
    public const string SectionName = "ClientIp";

    /// <summary>
    /// Optional HTTP request header that carries the client IP, for example
    /// <c>CF-Connecting-IP</c>. Leave empty to disable (default).
    /// </summary>
    public string TrustedHeader { get; set; } = string.Empty;

    /// <summary>
    /// Returns true when <paramref name="headerName"/> is a valid HTTP header
    /// name (ASCII letters, digits and hyphens only). The strict check stops a
    /// configuration mistake from being used to inject or read arbitrary
    /// request data as a client IP.
    /// </summary>
    public static bool IsValidHeaderName(string? headerName)
    {
        if (string.IsNullOrWhiteSpace(headerName))
        {
            return false;
        }

        foreach (var character in headerName)
        {
            if (!char.IsAsciiLetterOrDigit(character) && character != '-')
            {
                return false;
            }
        }

        return true;
    }
}
