namespace CommerceCore.Api.Services;

/// <summary>
/// Read-only view of the caller behind the current HTTP request.
/// <para>
/// Every value comes from the validated JWT claims. Nothing here is read from
/// the request body or the URL, so a client cannot pretend to be another
/// customer by sending a different id.
/// </para>
/// </summary>
public interface ICurrentUserService
{
    /// <summary>The authenticated customer id, or null when anonymous.</summary>
    int? CustomerId { get; }

    /// <summary>The authenticated customer's email, or null when anonymous.</summary>
    string? Email { get; }

    /// <summary>True when the caller has the Admin role.</summary>
    bool IsAdmin { get; }

    /// <summary>True when the request carries a valid, unexpired token.</summary>
    bool IsAuthenticated { get; }
}
