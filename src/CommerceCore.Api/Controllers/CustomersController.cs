using CommerceCore.Api.Dtos.Customers;
using CommerceCore.Api.Dtos.Customers.Addresses;
using CommerceCore.Api.Exceptions;
using CommerceCore.Api.Services;
using Microsoft.AspNetCore.Mvc;

namespace CommerceCore.Api.Controllers;

/// <summary>
/// CRUD endpoints for customers and their addresses.
/// <para>
/// Deletion is soft: DELETE deactivates the customer instead of removing the row.
/// Reads only return active customers.
/// </para>
/// <para>
/// Addresses are hard-deleted (DELETE removes the row).
/// </para>
/// </summary>
[ApiController]
[Route("api/v1/customers")]
public class CustomersController : ControllerBase
{
    private readonly ICustomerService _customerService;

    public CustomersController(ICustomerService customerService)
    {
        _customerService = customerService;
    }

    // ========== Customer Endpoints ==========

    /// <summary>
    /// Returns a single active customer with their addresses, or 404 if not found or inactive.
    /// </summary>
    [HttpGet("{id:int}")]
    [ProducesResponseType(typeof(CustomerResponse), StatusCodes.Status200OK)]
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
    /// Creates a new customer.
    /// </summary>
    [HttpPost]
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
    /// </summary>
    [HttpDelete("{id:int}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Deactivate(int id, CancellationToken cancellationToken)
    {
        var deactivated = await _customerService.DeactivateAsync(id, cancellationToken);

        if (!deactivated)
        {
            return NotFound(new ProblemDetails
            {
                Title = "Customer not found.",
                Status = StatusCodes.Status404NotFound
            });
        }

        return NoContent();
    }

    // ========== Address Endpoints ==========

    /// <summary>
    /// Returns all addresses for an active customer.
    /// </summary>
    [HttpGet("{customerId:int}/addresses")]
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
}