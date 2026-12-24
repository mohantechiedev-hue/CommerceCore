using System.Text.RegularExpressions;

namespace CommerceCore.Api.Security;

/// <summary>
/// Validates the bootstrap admin password. Stricter than customer registration
/// because this is a one-time, high-privilege account.
/// </summary>
public static class AdminBootstrapPasswordValidator
{
    /// <summary>
    /// Tries to validate the password.
    /// </summary>
    /// <param name="password">The password to validate.</param>
    /// <param name="errorMessage">A safe error message if validation fails; never contains the password.</param>
    /// <returns>True if valid, false otherwise.</returns>
    public static bool TryValidate(string password, out string errorMessage)
    {
        if (string.IsNullOrEmpty(password))
        {
            errorMessage = "Bootstrap password is required.";
            return false;
        }

        if (password.Length < 16)
        {
            errorMessage = "Bootstrap password must be at least 16 characters.";
            return false;
        }

        if (password.Length > 128)
        {
            errorMessage = "Bootstrap password must not exceed 128 characters.";
            return false;
        }

        if (password != password.Trim())
        {
            errorMessage = "Bootstrap password must not have leading or trailing whitespace.";
            return false;
        }

        if (!Regex.IsMatch(password, @"[A-Z]"))
        {
            errorMessage = "Bootstrap password must contain at least one uppercase letter.";
            return false;
        }

        if (!Regex.IsMatch(password, @"[a-z]"))
        {
            errorMessage = "Bootstrap password must contain at least one lowercase letter.";
            return false;
        }

        if (!Regex.IsMatch(password, @"\d"))
        {
            errorMessage = "Bootstrap password must contain at least one digit.";
            return false;
        }

        if (!Regex.IsMatch(password, @"[^A-Za-z0-9]"))
        {
            errorMessage = "Bootstrap password must contain at least one non-alphanumeric character.";
            return false;
        }

        errorMessage = string.Empty;
        return true;
    }
}