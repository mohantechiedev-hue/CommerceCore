using CommerceCore.Api.Dtos.Auth;
using CommerceCore.Api.Dtos.Customers;
using CommerceCore.Api.Dtos.Customers.Addresses;
using CommerceCore.Api.Exceptions;
using CommerceCore.Api.Security;
using CommerceCore.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CommerceCore.Api.Controllers;

/// <summary>
/// CRUD endpoints for customers and their addresses.
/// <para>
/// The <c>{id}</c> routes are administrative: they require the Admin role.
/// A signed-in customer uses the <c>/me</c> routes instead, where the customer
/// id comes from the validated JWT and never from the request.
/// </para>
/// <para>
/// Deletion is soft: DELETE deactivates the customer instead of removing the row.
/// Addresses are hard-deleted.
/// </para>
/// </summary>
[ApiController]
[Route("api/v1/customers")]
public class CustomersController : ControllerBase
{
    private readonly ICustomerService _customerService;
    private readonly IAuthService _authService;
    private readonly ICurrentUserService _currentUser;

    public CustomersController(
        ICustomerService customerService,
        IAuthService authService,
        ICurrentUserService currentUser)
    {
        _customerService = customerService;
        _authService = authService;
        _currentUser = currentUser;
    }

    // ========== "Me" Endpoints (authenticated customer) ==========

    /// <summary>
    /// Returns the authenticated customer's own profile and addresses.
    /// </summary>
    [HttpGet("me")]
    [Authorize(Policy = AuthorizationPolicies.CustomerOrAdmin)]
    [ProducesResponseType(typeof(CustomerResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> GetMe(CancellationToken cancellationToken)
    {
        if (ResolveCustomerId(out var customerId) is { } authError)
        {
            return authError;
        }

        var customer = await _customerService.GetByIdAsync(customerId, cancellationToken);

        if (customer is null)
        {
            return Unauthorized(new ProblemDetails
            {
                Title = "Account is not available.",
                Detail = "The account is inactive or no longer exists.",
                Status = StatusCodes.Status401Unauthorized
            });
        }

        return Ok(customer);
    }

    /// <summary>
    /// Updates the authenticated customer's own profile. Only provided fields change.
    /// </summary>
    [HttpPut("me")]
    [Authorize(Policy = AuthorizationPolicies.CustomerOrAdmin)]
    [ProducesResponseType(typeof(CustomerResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> UpdateMe(UpdateCustomerRequest request, CancellationToken cancellationToken)
    {
        if (ResolveCustomerId(out var customerId) is { } authError)
        {
            return authError;
        }

        try
        {
            var customer = await _customerService.UpdateAsync(customerId, request, cancellationToken);

            if (customer is null)
            {
                return Unauthorized(new ProblemDetails
                {
                    Title = "Account is not available.",
                    Detail = "The account is inactive or no longer exists.",
                    Status = StatusCodes.Status401Unauthorized
                });
            }

            return Ok(customer);
        }
        catch (DuplicateCustomerEmailException exception)
        {
            return Conflict(new ProblemDetails
            {
                Title = "Customer email already exists.",
                Detail = exception.Message,
                Status = StatusCodes.Status409Conflict
            });
        }
    }

    /// <summary>
    /// Changes the authenticated customer's own password.
    /// </summary>
    [HttpPut("me/password")]
    [Authorize(Policy = AuthorizationPolicies.CustomerOrAdmin)]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> ChangeMyPassword(
        ChangePasswordRequest request,
        CancellationToken cancellationToken)
    {
        if (ResolveCustomerId(out var customerId) is { } authError)
        {
            return authError;
        }

        var result = await _authService.ChangePasswordAsync(customerId, request, cancellationToken);

        return result switch
        {
            ChangePasswordResult.Success => Ok(new { message = "Password changed." }),
            ChangePasswordResult.NotFound => Unauthorized(new ProblemDetails
            {
                Title = "Account is not available.",
                Status = StatusCodes.Status401Unauthorized
            }),
            ChangePasswordResult.PasswordNotSet => BadRequest(new ProblemDetails
            {
                Title = "Password not set.",
                Detail = "This account has no password yet. Ask an administrator to set one.",
                Status = StatusCodes.Status400BadRequest
            }),
            _ => BadRequest(new ProblemDetails
            {
                Title = "Current password is incorrect.",
                Status = StatusCodes.Status400BadRequest
            })
        };
    }

    /// <summary>Returns the authenticated customer's own addresses.</summary>
    [HttpGet("me/addresses")]
    [Authorize(Policy = AuthorizationPolicies.CustomerOrAdmin)]
    [ProducesResponseType(typeof(IReadOnlyList<AddressResponse>), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> GetMyAddresses(CancellationToken cancellationToken)
    {
        if (ResolveCustomerId(out var customerId) is { } authError)
        {
            return authError;
        }

        var customer = await _customerService.GetByIdAsync(customerId, cancellationToken);
        if (customer is null)
        {
            return Unauthorized(new ProblemDetails
            {
                Title = "Account is not available.",
                Status = StatusCodes.Status401Unauthorized
            });
        }

        var addresses = await _customerService.GetAddressesAsync(customerId, cancellationToken);
        return Ok(addresses);
    }

    /// <summary>Adds an address for the authenticated customer.</summary>
    [HttpPost("me/addresses")]
    [Authorize(Policy = AuthorizationPolicies.CustomerOrAdmin)]
    [ProducesResponseType(typeof(AddressResponse), StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> AddMyAddress(CreateAddressRequest request, CancellationToken cancellationToken)
    {
        if (ResolveCustomerId(out var customerId) is { } authError)
        {
            return authError;
        }

        try
        {
            var address = await _customerService.AddAddressAsync(customerId, request, cancellationToken);

            return Created($"/api/v1/customers/me/addresses/{address.Id}", address);
        }
        catch (ArgumentException)
        {
            return Unauthorized(new ProblemDetails
            {
                Title = "Account is not available.",
                Status = StatusCodes.Status401Unauthorized
            });
        }
    }

    /// <summary>Updates one of the authenticated customer's own addresses.</summary>
    [HttpPut("me/addresses/{addressId:int}")]
    [Authorize(Policy = AuthorizationPolicies.CustomerOrAdmin)]
    [ProducesResponseType(typeof(AddressResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> UpdateMyAddress(
        int addressId,
        UpdateAddressRequest request,
        CancellationToken cancellationToken)
    {
        if (ResolveCustomerId(out var customerId) is { } authError)
        {
            return authError;
        }

        // The service filters by BOTH address id and customer id, so an address
        // belonging to someone else is treated as "not found" (404).
        var address = await _customerService.UpdateAddressAsync(customerId, addressId, request, cancellationToken);

        if (address is null)
        {
            return NotFound(new ProblemDetails
            {
                Title = "Address not found.",
                Status = StatusCodes.Status404NotFound
            });
        }

        return Ok(address);
    }

    /// <summary>Deletes one of the authenticated customer's own addresses.</summary>
    [HttpDelete("me/addresses/{addressId:int}")]
    [Authorize(Policy = AuthorizationPolicies.CustomerOrAdmin)]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> DeleteMyAddress(int addressId, CancellationToken cancellationToken)
    {
        if (ResolveCustomerId(out var customerId) is { } authError)
        {
            return authError;
        }

        var deleted = await _customerService.DeleteAddressAsync(customerId, addressId, cancellationToken);

        if (!deleted)
        {
            return NotFound(new ProblemDetails
            {
                Title = "Address not found.",
                Status = StatusCodes.Status404NotFound
            });
        }

        return NoContent();
    }

    // ========== Administrative Customer Endpoints ==========

    /// <summary>
    /// Returns a single active customer with their addresses, or 404 if not found or inactive.
    /// </summary>
    [HttpGet("{id:int}")]
    [Authorize(Policy = AuthorizationPolicies.AdminOnly)]
    [ProducesResponseType(typeof(CustomerResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetById(int id, CancellationToken cancellationToken)
    {
        var customer = await _customerService.GetByIdAsync(id, cancellationToken);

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

    /// <summary>
    /// Creates a new customer record without a password. Public registration
    /// uses POST /api/v1/auth/register instead.
    /// </summary>
    [HttpPost]
    [Authorize(Policy = AuthorizationPolicies.AdminOnly)]
    [ProducesResponseType(typeof(CustomerResponse), StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Create(CreateCustomerRequest request, CancellationToken cancellationToken)
    {
        try
        {
            var customer = await _customerService.CreateAsync(request, cancellationToken);

            return CreatedAtAction(
                nameof(GetById),
                new { id = customer.Id },
                customer);
        }
        catch (DuplicateCustomerEmailException exception)
        {
            return Conflict(new ProblemDetails
            {
                Title = "Customer email already exists.",
                Detail = exception.Message,
                Status = StatusCodes.Status409Conflict
            });
        }
    }

    /// <summary>
    /// Updates an active customer. Only provided fields are updated.
    /// </summary>
    [HttpPut("{id:int}")]
    [Authorize(Policy = AuthorizationPolicies.AdminOnly)]
    [ProducesResponseType(typeof(CustomerResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Update(int id, UpdateCustomerRequest request, CancellationToken cancellationToken)
    {
        try
        {
            var customer = await _customerService.UpdateAsync(id, request, cancellationToken);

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
                Title = "Customer email already exists.",
                Detail = exception.Message,
                Status = StatusCodes.Status409Conflict
            });
        }
    }

    /// <summary>
    /// Deactivates a customer (soft delete). The row is kept and its email
    /// becomes available for reuse.
    /// <para>
    /// Admins cannot deactivate themselves or another Admin. The caller id is
    /// always taken from the validated JWT, never from the request.
    /// </para>
    /// </summary>
    [HttpDelete("{id:int}")]
    [Authorize(Policy = AuthorizationPolicies.AdminOnly)]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Deactivate(int id, CancellationToken cancellationToken)
    {
        if (ResolveCustomerId(out var callerId) is { } authError)
        {
            return authError;
        }

        var result = await _customerService.DeactivateAsync(id, callerId, cancellationToken);

        return result switch
        {
            DeactivateCustomerResult.Deactivated => NoContent(),
            DeactivateCustomerResult.NotFound => NotFound(new ProblemDetails
            {
                Title = "Customer not found.",
                Status = StatusCodes.Status404NotFound
            }),
            DeactivateCustomerResult.Forbidden => StatusCode(StatusCodes.Status403Forbidden, new ProblemDetails
            {
                Title = "Customer cannot be deactivated.",
                Detail = "An administrator cannot deactivate themselves or another administrator.",
                Status = StatusCodes.Status403Forbidden
            }),
            _ => StatusCode(StatusCodes.Status500InternalServerError)
        };
    }

    // ========== Administrative Address Endpoints ==========

    /// <summary>
    /// Returns all addresses for an active customer.
    /// </summary>
    [HttpGet("{customerId:int}/addresses")]
    [Authorize(Policy = AuthorizationPolicies.AdminOnly)]
    [ProducesResponseType(typeof(IReadOnlyList<AddressResponse>), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetAddresses(int customerId, CancellationToken cancellationToken)
    {
        // Verify customer exists and is active
        var customer = await _customerService.GetByIdAsync(customerId, cancellationToken);
        if (customer is null)
        {
            return NotFound(new ProblemDetails
            {
                Title = "Customer not found.",
                Status = StatusCodes.Status404NotFound
            });
        }

        var addresses = await _customerService.GetAddressesAsync(customerId, cancellationToken);
        return Ok(addresses);
    }

    /// <summary>
    /// Adds a new address for a customer.
    /// First address automatically becomes default.
    /// </summary>
    [HttpPost("{customerId:int}/addresses")]
    [Authorize(Policy = AuthorizationPolicies.AdminOnly)]
    [ProducesResponseType(typeof(AddressResponse), StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> AddAddress(int customerId, CreateAddressRequest request, CancellationToken cancellationToken)
    {
        try
        {
            var address = await _customerService.AddAddressAsync(customerId, request, cancellationToken);

            return CreatedAtAction(
                nameof(GetAddresses),
                new { customerId },
                address);
        }
        catch (ArgumentException exception)
        {
            return NotFound(new ProblemDetails
            {
                Title = "Customer not found.",
                Detail = exception.Message,
                Status = StatusCodes.Status404NotFound
            });
        }
    }

    /// <summary>
    /// Updates an address. Only provided fields are updated.
    /// Setting IsDefault=true unsets the previous default address.
    /// </summary>
    [HttpPut("{customerId:int}/addresses/{addressId:int}")]
    [Authorize(Policy = AuthorizationPolicies.AdminOnly)]
    [ProducesResponseType(typeof(AddressResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> UpdateAddress(int customerId, int addressId, UpdateAddressRequest request, CancellationToken cancellationToken)
    {
        var address = await _customerService.UpdateAddressAsync(customerId, addressId, request, cancellationToken);

        if (address is null)
        {
            return NotFound(new ProblemDetails
            {
                Title = "Address not found.",
                Status = StatusCodes.Status404NotFound
            });
        }

        return Ok(address);
    }

    /// <summary>
    /// Deletes an address (hard delete).
    /// If the deleted address was the default, another address becomes default (if any exist).
    /// </summary>
    [HttpDelete("{customerId:int}/addresses/{addressId:int}")]
    [Authorize(Policy = AuthorizationPolicies.AdminOnly)]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> DeleteAddress(int customerId, int addressId, CancellationToken cancellationToken)
    {
        var deleted = await _customerService.DeleteAddressAsync(customerId, addressId, cancellationToken);

        if (!deleted)
        {
            return NotFound(new ProblemDetails
            {
                Title = "Address not found.",
                Status = StatusCodes.Status404NotFound
            });
        }

        return NoContent();
    }

    // ========== Helpers ==========

    /// <summary>
    /// Returns an error result when there is no authenticated customer, or null
    /// when a valid customer id was resolved. The id always comes from the JWT.
    /// </summary>
    private IActionResult? ResolveCustomerId(out int customerId)
    {
        customerId = _currentUser.CustomerId ?? 0;

        return customerId == 0
            ? Unauthorized(new ProblemDetails
            {
                Title = "Authentication required.",
                Status = StatusCodes.Status401Unauthorized
            })
            : null;
    }
}
