namespace CommerceCore.Api.Security;

/// <summary>
/// The role names used in the database and in JWT claims.
/// Keeping them in one place avoids typos such as "admin" vs "Admin".
/// </summary>
public static class Roles
{
    public const string Customer = "Customer";

    public const string Staff = "Staff";

    public const string Admin = "Admin";
}
