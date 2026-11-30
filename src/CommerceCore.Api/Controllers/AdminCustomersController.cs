using CommerceCore.Api.Dtos.Auth;
using CommerceCore.Api.Security;
using CommerceCore.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CommerceCore.Api.Controllers;

/// <summary>
/// Administrative customer operations that do not fit the public auth flow.
/// <para>
/// This controller exists so that a pre-auth customer (one with no password)
/// can be given a password safely. Someone who only knows the victim's email
/// cannot use it: the endpoint requires the Admin role.
/// </para>
/// </summary>
[ApiController]
[Route("api/v1/admin/customers")]
[Authorize(Policy = AuthorizationPolicies.AdminOnly)]
public class AdminCustomersController : ControllerBase
{
    private readonly IAuthService _authService;

    public AdminCustomersController(IAuthService authService)
    {
        _authService = authService;
    }

    /// <summary>
    /// Sets a password for an active customer. The administrator is
    /// responsible for delivering the temporary password through a secure
    /// out-of-band channel.
    /// </summary>
    [HttpPost("{id:int}/set-password")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> SetPassword(
        int id,
        SetPasswordRequest request,
        CancellationToken cancellationToken)
    {
        var updated = await _authService.SetPasswordAsync(id, request, cancellationToken);

        if (!updated)
        {
            return NotFound(new ProblemDetails
            {
                Title = "Customer not found.",
                Status = StatusCodes.Status404NotFound
            });
        }

        return Ok(new { message = "Password updated." });
    }
}
