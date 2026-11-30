using CommerceCore.Api.Dtos.Cart;
using CommerceCore.Api.Exceptions;
using CommerceCore.Api.Security;
using CommerceCore.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CommerceCore.Api.Controllers;

/// <summary>
/// Shopping cart endpoints for the authenticated customer.
/// <para>
/// All endpoints use the <c>/me</c> prefix, meaning the customer id is
/// derived from the validated JWT claims — never from the request body or URL.
/// This ensures customers can only access their own cart.
/// </para>
/// <para>
/// The <see cref="AuthorizationPolicies.CustomerOnly"/> policy ensures that
/// administrators cannot access customer carts through these endpoints.
/// Admins must use administrative endpoints if they need to inspect carts.
/// </para>
/// </summary>
[ApiController]
[Route("api/v1/cart")]
[Authorize(Policy = AuthorizationPolicies.CustomerOnly)]
public class CartController : ControllerBase
{
    private readonly ICartService _cartService;
    private readonly ICurrentUserService _currentUser;

    public CartController(ICartService cartService, ICurrentUserService currentUser)
    {
        _cartService = cartService;
        _currentUser = currentUser;
    }

    /// <summary>
    /// Returns the authenticated customer's cart.
    /// Creates an empty cart if one doesn't exist yet.
    /// </summary>
    [HttpGet("me")]
    [ProducesResponseType(typeof(CartResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public async Task<IActionResult> GetMyCart(CancellationToken cancellationToken)
    {
        if (ResolveCustomerId(out var customerId) is { } authError)
        {
            return authError;
        }

        var cart = await _cartService.GetOrCreateCartAsync(customerId, cancellationToken);
        return Ok(cart);
    }

    /// <summary>
    /// Adds a product to the cart.
    /// If the product is already in the cart, the quantity is increased.
    /// </summary>
    [HttpPost("me/items")]
    [ProducesResponseType(typeof(CartItemResponse), StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> AddItem(AddCartItemRequest request, CancellationToken cancellationToken)
    {
        if (ResolveCustomerId(out var customerId) is { } authError)
        {
            return authError;
        }

        try
        {
            var item = await _cartService.AddItemAsync(customerId, request, cancellationToken);
            return Created($"/api/v1/cart/me/items/{item.Id}", item);
        }
        catch (KeyNotFoundException)
        {
            return NotFound(new ProblemDetails
            {
                Title = "Product not found.",
                Status = StatusCodes.Status404NotFound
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
    }

    /// <summary>
    /// Updates the quantity of a cart item.
    /// Quantity must be at least 1. Use DELETE to remove an item entirely.
    /// </summary>
    [HttpPut("me/items/{itemId:int}")]
    [ProducesResponseType(typeof(CartItemResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> UpdateItem(int itemId, UpdateCartItemRequest request, CancellationToken cancellationToken)
    {
        if (ResolveCustomerId(out var customerId) is { } authError)
        {
            return authError;
        }

        try
        {
            var item = await _cartService.UpdateItemAsync(customerId, itemId, request, cancellationToken);

            if (item is null)
            {
                return NotFound(new ProblemDetails
                {
                    Title = "Cart item not found.",
                    Status = StatusCodes.Status404NotFound
                });
            }

            return Ok(item);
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
    }

    /// <summary>
    /// Removes a specific item from the cart.
    /// </summary>
    [HttpDelete("me/items/{itemId:int}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> RemoveItem(int itemId, CancellationToken cancellationToken)
    {
        if (ResolveCustomerId(out var customerId) is { } authError)
        {
            return authError;
        }

        var removed = await _cartService.RemoveItemAsync(customerId, itemId, cancellationToken);

        if (!removed)
        {
            return NotFound(new ProblemDetails
            {
                Title = "Cart item not found.",
                Status = StatusCodes.Status404NotFound
            });
        }

        return NoContent();
    }

    /// <summary>
    /// Clears all items from the cart.
    /// </summary>
    [HttpDelete("me/items")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public async Task<IActionResult> ClearCart(CancellationToken cancellationToken)
    {
        if (ResolveCustomerId(out var customerId) is { } authError)
        {
            return authError;
        }

        await _cartService.ClearCartAsync(customerId, cancellationToken);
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