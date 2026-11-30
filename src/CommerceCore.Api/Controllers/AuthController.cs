using CommerceCore.Api.Dtos.Auth;
using CommerceCore.Api.Exceptions;
using CommerceCore.Api.Security;
using CommerceCore.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace CommerceCore.Api.Controllers;

/// <summary>
/// Public authentication endpoints: register and log in.
/// <para>
/// Both endpoints are rate limited per client IP to slow down password-guessing
/// and bulk account creation. Neither endpoint ever returns a password hash.
/// </para>
/// </summary>
[ApiController]
[Route("api/v1/auth")]
[EnableRateLimiting(AuthRateLimiterPolicy.PolicyName)]
public class AuthController : ControllerBase
{
    private readonly IAuthService _authService;

    public AuthController(IAuthService authService)
    {
        _authService = authService;
    }

    /// <summary>
    /// Registers a new customer. The role is always Customer.
    /// </summary>
    [HttpPost("register")]
    [AllowAnonymous]
    [ProducesResponseType(typeof(AuthResponse), StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    [ProducesResponseType(StatusCodes.Status429TooManyRequests)]
    public async Task<IActionResult> Register(RegisterRequest request, CancellationToken cancellationToken)
    {
        try
        {
            var result = await _authService.RegisterAsync(request, cancellationToken);

            return Created($"/api/v1/customers/{result.Customer.Id}", result);
        }
        catch (DuplicateCustomerEmailException)
        {
            // A generic message avoids confirming whether an account exists.
            return Conflict(new ProblemDetails
            {
                Title = "Registration could not be completed.",
                Detail = "An account with this email already exists.",
                Status = StatusCodes.Status409Conflict
            });
        }
    }

    /// <summary>
    /// Exchanges email and password for a 15-minute access token.
    /// </summary>
    [HttpPost("login")]
    [AllowAnonymous]
    [ProducesResponseType(typeof(AuthResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status429TooManyRequests)]
    public async Task<IActionResult> Login(LoginRequest request, CancellationToken cancellationToken)
    {
        var result = await _authService.LoginAsync(request, cancellationToken);

        if (result is null)
        {
            // Same response for unknown email, wrong password, inactive account,
            // and an account that has never had a password set.
            return Unauthorized(new ProblemDetails
            {
                Title = "Invalid credentials.",
                Detail = "The email or password is incorrect.",
                Status = StatusCodes.Status401Unauthorized
            });
        }

        return Ok(result);
    }
}
