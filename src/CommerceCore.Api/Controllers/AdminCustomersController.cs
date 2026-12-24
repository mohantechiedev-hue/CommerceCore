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
/// Administrative customer operations.
/// <para>
/// This controller exists so that a pre-auth customer (one with no password)
/// can be given a password safely. Someone who only knows the victim's email
/// cannot use it: the endpoint requires the Admin role.
/// </para>
/// <para>
/// Staff account management lives in <see cref="AdminStaffController"/>.
/// </para>
/// </summary>
[ApiController]
[Route("api/v1/admin/customers")]
[Authorize(Policy = AuthorizationPolicies.AdminOnly)]
public class AdminCustomersController : ControllerBase
{
    private readonly IAuthService _authService;
    private readonly ICustomerService _customerService;

    public AdminCustomersController(
        IAuthService authService,
        ICustomerService customerService)
    {
        _authService = authService;
        _customerService = customerService;
    }

    /// <summary>
    /// Returns a paged list of customers (Role=Customer) with optional search and isActive filter.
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
        var result = await _customerService.GetPagedAsync(page, pageSize, search, isActive, cancellationToken);
        return Ok(result);
    }

    /// <summary>
    /// Returns any account (customer or staff), including inactive accounts,
    /// so administrators can inspect and reactivate deactivated records.
    /// </summary>
    [HttpGet("{id:int}")]
    [ProducesResponseType(typeof(CustomerResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetById(int id, CancellationToken cancellationToken)
    {
        var account = await _customerService.GetIncludingInactiveAsync(id, cancellationToken);

        if (account is null)
        {
            return NotFound(new ProblemDetails
            {
                Title = "Account not found.",
                Status = StatusCodes.Status404NotFound
            });
        }

        return Ok(account);
    }

    /// <summary>
    /// Reactivates a deactivated customer account. The account keeps its
    /// history, orders and addresses; only the active flag changes.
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
            var customer = await _customerService.ActivateAsync(id, cancellationToken);

            if (customer is null)
            {
                return NotFound(new ProblemDetails
                {
                    Title = "Customer not found.",
                    Status = StatusCodes.Status404NotFound
                });
            }

            return Ok(customer);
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
        var updated = await _authService.SetPasswordAsync(
            id,
            request,
            Roles.Customer,
            cancellationToken);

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
