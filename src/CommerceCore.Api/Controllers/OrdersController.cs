using CommerceCore.Api.Dtos.Orders;
using CommerceCore.Api.Exceptions;
using CommerceCore.Api.Security;
using CommerceCore.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CommerceCore.Api.Controllers;

/// <summary>
/// Order endpoints for customers and administrators.
/// <para>
/// Customer endpoints use the <c>/me</c> prefix, meaning the customer id is
/// derived from the validated JWT claims — never from the request body or URL.
/// This ensures customers can only access their own orders.
/// </para>
/// <para>
/// Staff endpoints are under <c>/admin</c> and require the Staff or Admin role.
/// </para>
/// </summary>
[ApiController]
[Route("api/v1/orders")]
public class OrdersController : ControllerBase
{
    private readonly IOrderService _orderService;
    private readonly ICurrentUserService _currentUser;

    public OrdersController(IOrderService orderService, ICurrentUserService currentUser)
    {
        _orderService = orderService;
        _currentUser = currentUser;
    }

    // ========== Customer Endpoints ==========

    /// <summary>
    /// Creates an order from the authenticated customer's cart.
    /// Performs transactional checkout with stock validation and deduction.
    /// </summary>
    [HttpPost("me")]
    [Authorize(Policy = AuthorizationPolicies.CustomerOnly)]
    [ProducesResponseType(typeof(OrderResponse), StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> CreateOrder(CreateOrderRequest request, CancellationToken cancellationToken)
    {
        if (ResolveCustomerId(out var customerId) is { } authError)
        {
            return authError;
        }

        try
        {
            var order = await _orderService.CreateOrderAsync(customerId, request.ShippingAddressId, cancellationToken);
            return Created($"/api/v1/orders/me/{order.Id}", order);
        }
        catch (CartEmptyException)
        {
            return BadRequest(new ProblemDetails
            {
                Title = "Cart is empty.",
                Status = StatusCodes.Status400BadRequest
            });
        }
        catch (AddressRequiredException exception)
        {
            return BadRequest(new ProblemDetails
            {
                Title = "Delivery address required.",
                Detail = exception.Message,
                Status = StatusCodes.Status400BadRequest
            });
        }
        catch (AddressNotFoundException exception)
        {
            return BadRequest(new ProblemDetails
            {
                Title = "Delivery address not found.",
                Detail = exception.Message,
                Status = StatusCodes.Status400BadRequest
            });
        }
        catch (ProductNotActiveException exception)
        {
            return BadRequest(new ProblemDetails
            {
                Title = "Product is not available.",
                Detail = exception.Message,
                Status = StatusCodes.Status400BadRequest
            });
        }
        catch (InsufficientStockException exception)
        {
            return Conflict(new ProblemDetails
            {
                Title = "Insufficient stock.",
                Detail = exception.Message,
                Status = StatusCodes.Status409Conflict
            });
        }
        catch (DuplicateCheckoutException)
        {
            return Conflict(new ProblemDetails
            {
                Title = "Concurrent checkout detected.",
                Status = StatusCodes.Status409Conflict
            });
        }
    }

    /// <summary>
    /// Returns the authenticated customer's orders (paginated).
    /// </summary>
    [HttpGet("me")]
    [Authorize(Policy = AuthorizationPolicies.CustomerOnly)]
    [ProducesResponseType(typeof(PagedResponse<OrderResponse>), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public async Task<IActionResult> GetMyOrders(
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20,
        CancellationToken cancellationToken = default)
    {
        if (ResolveCustomerId(out var customerId) is { } authError)
        {
            return authError;
        }

        var orders = await _orderService.GetMyOrdersAsync(customerId, page, pageSize, cancellationToken);
        return Ok(orders);
    }

    /// <summary>
    /// Returns a specific order belonging to the authenticated customer.
    /// </summary>
    [HttpGet("me/{orderId:int}")]
    [Authorize(Policy = AuthorizationPolicies.CustomerOnly)]
    [ProducesResponseType(typeof(OrderResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetMyOrder(int orderId, CancellationToken cancellationToken)
    {
        if (ResolveCustomerId(out var customerId) is { } authError)
        {
            return authError;
        }

        var order = await _orderService.GetMyOrderByIdAsync(customerId, orderId, cancellationToken);

        if (order is null)
        {
            return NotFound(new ProblemDetails
            {
                Title = "Order not found.",
                Status = StatusCodes.Status404NotFound
            });
        }

        return Ok(order);
    }

    /// <summary>
    /// Cancels an order belonging to the authenticated customer.
    /// Only allowed for Pending or Confirmed orders. Restores stock.
    /// </summary>
    [HttpPost("me/{orderId:int}/cancel")]
    [Authorize(Policy = AuthorizationPolicies.CustomerOnly)]
    [ProducesResponseType(typeof(OrderResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> CancelMyOrder(int orderId, CancellationToken cancellationToken)
    {
        if (ResolveCustomerId(out var customerId) is { } authError)
        {
            return authError;
        }

        try
        {
            var order = await _orderService.CancelOrderAsync(customerId, orderId, cancellationToken);

            if (order is null)
            {
                return NotFound(new ProblemDetails
                {
                    Title = "Order not found.",
                    Status = StatusCodes.Status404NotFound
                });
            }

            return Ok(order);
        }
        catch (InvalidOrderStatusTransitionException exception)
        {
            return BadRequest(new ProblemDetails
            {
                Title = "Invalid status transition.",
                Detail = exception.Message,
                Status = StatusCodes.Status400BadRequest
            });
        }
        catch (InvalidOperationException) when (cancellationToken.IsCancellationRequested)
        {
            throw;
        }
        catch (InvalidOperationException)
        {
            // Concurrency conflict after retries
            return Conflict(new ProblemDetails
            {
                Title = "Concurrency conflict.",
                Detail = "Order was modified by another request. Please retry.",
                Status = StatusCodes.Status409Conflict
            });
        }
    }

    // ========== Admin Endpoints ==========

    /// <summary>
    /// Returns all orders (paginated, optionally filtered by status or searched
    /// by order number). Staff or Admin.
    /// </summary>
    [HttpGet("admin/orders")]
    [Authorize(Policy = AuthorizationPolicies.StaffOrAdmin)]
    [ProducesResponseType(typeof(PagedResponse<OrderResponse>), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public async Task<IActionResult> GetAllOrders(
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20,
        [FromQuery] string? status = null,
        [FromQuery] string? search = null,
        CancellationToken cancellationToken = default)
    {
        var orders = await _orderService.GetAllOrdersAsync(page, pageSize, status, search, cancellationToken);
        return Ok(orders);
    }

    /// <summary>
    /// Returns a specific order by ID. Staff or Admin.
    /// </summary>
    [HttpGet("admin/orders/{orderId:int}")]
    [Authorize(Policy = AuthorizationPolicies.StaffOrAdmin)]
    [ProducesResponseType(typeof(OrderResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetOrderAdmin(int orderId, CancellationToken cancellationToken)
    {
        var order = await _orderService.GetOrderByIdAdminAsync(orderId, cancellationToken);

        if (order is null)
        {
            return NotFound(new ProblemDetails
            {
                Title = "Order not found.",
                Status = StatusCodes.Status404NotFound
            });
        }

        return Ok(order);
    }

    /// <summary>
    /// Updates an order's status. Staff or Admin.
    /// Validates transitions and restores stock on eligible cancellations.
    /// </summary>
    [HttpPut("admin/orders/{orderId:int}/status")]
    [Authorize(Policy = AuthorizationPolicies.StaffOrAdmin)]
    [ProducesResponseType(typeof(OrderResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> UpdateOrderStatus(int orderId, UpdateOrderStatusRequest request, CancellationToken cancellationToken)
    {
        try
        {
            var order = await _orderService.UpdateOrderStatusAsync(orderId, request.Status, cancellationToken);

            if (order is null)
            {
                return NotFound(new ProblemDetails
                {
                    Title = "Order not found.",
                    Status = StatusCodes.Status404NotFound
                });
            }

            return Ok(order);
        }
        catch (InvalidOrderStatusTransitionException exception)
        {
            return BadRequest(new ProblemDetails
            {
                Title = "Invalid status transition.",
                Detail = exception.Message,
                Status = StatusCodes.Status400BadRequest
            });
        }
        catch (InvalidOperationException) when (cancellationToken.IsCancellationRequested)
        {
            throw;
        }
        catch (InvalidOperationException)
        {
            // Concurrency conflict after retries
            return Conflict(new ProblemDetails
            {
                Title = "Concurrency conflict.",
                Detail = "Order was modified by another request. Please retry.",
                Status = StatusCodes.Status409Conflict
            });
        }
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