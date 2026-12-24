using CommerceCore.Api.Dtos.Admin;
using CommerceCore.Api.Dtos.Auth;
using CommerceCore.Api.Dtos.Customers;
using CommerceCore.Api.Exceptions;
using CommerceCore.Api.Security;
using CommerceCore.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CommerceCore.Api.Controllers;

/// <summary>
/// Administrative staff account operations.
/// <para>
/// Routes stay under <c>/api/v1/admin/customers/staff</c> so existing clients
/// are unchanged, while staff management has its own controller and policy.
/// </para>
/// </summary>
[ApiController]
[Route("api/v1/admin/customers/staff")]
[Authorize(Policy = AuthorizationPolicies.AdminOnly)]
public class AdminStaffController : ControllerBase
{
    private readonly IAuthService _authService;
    private readonly ICustomerService _customerService;
    private readonly ICurrentUserService _currentUser;

    public AdminStaffController(
        IAuthService authService,
        ICustomerService customerService,
        ICurrentUserService currentUser)
    {
        _authService = authService;
        _customerService = customerService;
        _currentUser = currentUser;
    }

    /// <summary>
    /// Returns a paged list of staff members (Role=Staff) with optional search and isActive filter.
    /// </summary>
    [HttpGet]
    [ProducesResponseType(typeof(PagedResponse<AdminCustomerListItemResponse>), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public async Task<IActionResult> GetAll(
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20,
        [FromQuery] string? search = null,
        [FromQuery] bool? isActive = null,
        CancellationToken cancellationToken = default)
    {
        var result = await _customerService.GetStaffPagedAsync(page, pageSize, search, isActive, cancellationToken);
        return Ok(result);
    }

    /// <summary>
    /// Creates a new Staff account (no password; set one separately).
    /// </summary>
    [HttpPost]
    [ProducesResponseType(typeof(CustomerResponse), StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Create(
        CreateCustomerRequest request,
        CancellationToken cancellationToken = default)
    {
        try
        {
            var staff = await _customerService.CreateStaffAsync(request, cancellationToken);

            return CreatedAtAction(
                nameof(GetById),
                new { id = staff.Id },
                staff);
        }
        catch (DuplicateCustomerEmailException exception)
        {
            return Conflict(new ProblemDetails
            {
                Title = "Staff email already exists.",
                Detail = exception.Message,
                Status = StatusCodes.Status409Conflict
            });
        }
    }

    /// <summary>
    /// Returns a single staff member, including inactive accounts, with addresses.
    /// </summary>
    [HttpGet("{id:int}")]
    [ProducesResponseType(typeof(CustomerResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetById(int id, CancellationToken cancellationToken)
    {
        var staff = await _customerService.GetIncludingInactiveAsync(id, cancellationToken);

        if (staff is null || staff.Role != Roles.Staff)
        {
            return NotFound(new ProblemDetails
            {
                Title = "Staff member not found.",
                Status = StatusCodes.Status404NotFound
            });
        }

        return Ok(staff);
    }

    /// <summary>
    /// Updates an active staff member. Only provided fields are updated.
    /// </summary>
    [HttpPut("{id:int}")]
    [ProducesResponseType(typeof(CustomerResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Update(
        int id,
        UpdateCustomerRequest request,
        CancellationToken cancellationToken = default)
    {
        try
        {
            var staff = await _customerService.UpdateStaffAsync(id, request, cancellationToken);

            if (staff is null)
            {
                return NotFound(new ProblemDetails
                {
                    Title = "Staff member not found.",
                    Status = StatusCodes.Status404NotFound
                });
            }

            return Ok(staff);
        }
        catch (DuplicateCustomerEmailException exception)
        {
            return Conflict(new ProblemDetails
            {
                Title = "Staff email already exists.",
                Detail = exception.Message,
                Status = StatusCodes.Status409Conflict
            });
        }
    }

    /// <summary>
    /// Deactivates a staff member (soft delete).
    /// </summary>
    [HttpDelete("{id:int}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Deactivate(int id, CancellationToken cancellationToken)
    {
        if (ResolveCallerId(out var callerId) is { } authError)
        {
            return authError;
        }

        var result = await _customerService.DeactivateStaffAsync(id, callerId, cancellationToken);

        return result switch
        {
            DeactivateCustomerResult.Deactivated => NoContent(),
            DeactivateCustomerResult.NotFound => NotFound(new ProblemDetails
            {
                Title = "Staff member not found.",
                Status = StatusCodes.Status404NotFound
            }),
            DeactivateCustomerResult.Forbidden => StatusCode(StatusCodes.Status403Forbidden, new ProblemDetails
            {
                Title = "Staff member cannot be deactivated.",
                Detail = "An administrator cannot deactivate themselves.",
                Status = StatusCodes.Status403Forbidden
            }),
            _ => StatusCode(StatusCodes.Status500InternalServerError)
        };
    }

    /// <summary>
    /// Reactivates a deactivated staff account.
    /// </summary>
    [HttpPost("{id:int}/activate")]
    [ProducesResponseType(typeof(CustomerResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Activate(int id, CancellationToken cancellationToken)
    {
        try
        {
            var staff = await _customerService.ActivateStaffAsync(id, cancellationToken);

            if (staff is null)
            {
                return NotFound(new ProblemDetails
                {
                    Title = "Staff member not found.",
                    Status = StatusCodes.Status404NotFound
                });
            }

            return Ok(staff);
        }
        catch (DuplicateCustomerEmailException exception)
        {
            return Conflict(new ProblemDetails
            {
                Title = "Email already in use.",
                Detail = exception.Message,
                Status = StatusCodes.Status409Conflict
            });
        }
    }

    /// <summary>
    /// Sets a password for an active staff member.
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
        // SetPasswordAsync already requires an active account with Role=Staff,
        // so a separate lookup would duplicate the same query and race.
        var updated = await _authService.SetPasswordAsync(
            id,
            request,
            Roles.Staff,
            cancellationToken);

        if (!updated)
        {
            return NotFound(new ProblemDetails
            {
                Title = "Staff member not found.",
                Status = StatusCodes.Status404NotFound
            });
        }

        return Ok(new { message = "Password updated." });
    }

    private IActionResult? ResolveCallerId(out int callerId)
    {
        callerId = _currentUser.CustomerId ?? 0;

        return callerId == 0
            ? Unauthorized(new ProblemDetails
            {
                Title = "Authentication required.",
                Status = StatusCodes.Status401Unauthorized
            })
            : null;
    }
}
