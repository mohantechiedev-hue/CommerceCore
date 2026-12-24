namespace CommerceCore.Api.Security;

/// <summary>
/// Names of the authorization policies registered in Program.cs.
/// Controllers refer to these constants instead of hard-coded strings.
/// </summary>
public static class AuthorizationPolicies
{
    /// <summary>Only authenticated users with the Admin role.</summary>
    public const string AdminOnly = "AdminOnly";

    /// <summary>Authenticated users with either the Customer or Admin role.</summary>
    public const string CustomerOrAdmin = "CustomerOrAdmin";

    /// <summary>Only authenticated users with the Customer role.
    /// Admins are explicitly excluded from customer-facing endpoints.</summary>
    public const string CustomerOnly = "CustomerOnly";

    /// <summary>Authenticated users with either the Staff or Admin role.
    /// Used for store operations: catalogue management, order management, reporting.</summary>
    public const string StaffOrAdmin = "StaffOrAdmin";
}
