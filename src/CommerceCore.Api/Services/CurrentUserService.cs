using System.IdentityModel.Tokens.Jwt;
using CommerceCore.Api.Security;
using Microsoft.AspNetCore.Http;

namespace CommerceCore.Api.Services;

/// <summary>
/// Reads the authenticated customer from the current request's claims
/// principal, which ASP.NET Core already validated when it accepted the JWT.
/// </summary>
public class CurrentUserService : ICurrentUserService
{
    private readonly IHttpContextAccessor _httpContextAccessor;

    public CurrentUserService(IHttpContextAccessor httpContextAccessor)
    {
        _httpContextAccessor = httpContextAccessor;
    }

    private System.Security.Claims.ClaimsPrincipal? User =>
        _httpContextAccessor.HttpContext?.User;

    public int? CustomerId
    {
        get
        {
            var rawId = User?.FindFirst(JwtRegisteredClaimNames.Sub)?.Value;

            return int.TryParse(rawId, out var id) ? id : null;
        }
    }

    public string? Email => User?.FindFirst(JwtRegisteredClaimNames.Email)?.Value;

    public bool IsAdmin => User?.IsInRole(Roles.Admin) ?? false;

    public bool IsAuthenticated => User?.Identity?.IsAuthenticated ?? false;
}
