using CommerceCore.Api.Dtos.Auth;
using CommerceCore.Api.Exceptions;
using CommerceCore.Api.Models;
using CommerceCore.Api.Security;
using CommerceCore.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Extensions.Options;

namespace CommerceCore.Api.Controllers;

/// <summary>
/// Public authentication endpoints: register, log in, refresh, and logout.
/// <para>
/// Register, login, and refresh are rate limited per client IP. Logout is not rate limited.
/// </para>
/// <para>
/// Register, login, and refresh set a Secure, HttpOnly, SameSite=Strict cookie at /api/v1/auth.
/// Logout clears that cookie. The cookie value is a raw refresh token; only its hash is stored.
/// </para>
/// </summary>
[ApiController]
[Route("api/v1/auth")]
public class AuthController : ControllerBase
{
    private readonly IAuthService _authService;
    private readonly IRefreshTokenService _refreshTokenService;
    private readonly IJwtTokenService _jwtTokenService;
    private readonly RefreshTokenOptions _refreshTokenOptions;

    public AuthController(
        IAuthService authService,
        IRefreshTokenService refreshTokenService,
        IJwtTokenService jwtTokenService,
        IOptions<RefreshTokenOptions> refreshTokenOptions)
    {
        _authService = authService;
        _refreshTokenService = refreshTokenService;
        _jwtTokenService = jwtTokenService;
        _refreshTokenOptions = refreshTokenOptions.Value;
    }

    /// <summary>
    /// Registers a new customer. The role is always Customer.
    /// Sets a refresh-token cookie on success.
    /// </summary>
    [HttpPost("register")]
    [AllowAnonymous]
    [EnableRateLimiting(AuthRateLimiterPolicy.PolicyName)]
    [ProducesResponseType(typeof(AuthResponse), StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    [ProducesResponseType(StatusCodes.Status429TooManyRequests)]
    public async Task<IActionResult> Register(RegisterRequest request, CancellationToken cancellationToken)
    {
        try
        {
            var result = await _authService.RegisterAsync(request, cancellationToken);

            // Issue refresh token and set cookie
            var ip = GetClientIp();
            var issueResult = await _refreshTokenService.IssueAsync(
                await _authService.GetActiveCustomerByEmailAsync(result.Customer.Email, cancellationToken)
                    ?? throw new InvalidOperationException("Customer not found after registration"),
                ip,
                cancellationToken);

            if (issueResult.Success)
            {
                SetRefreshCookie(issueResult.RawToken!);
            }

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
    /// Sets a refresh-token cookie on success.
    /// </summary>
    [HttpPost("login")]
    [AllowAnonymous]
    [EnableRateLimiting(AuthRateLimiterPolicy.PolicyName)]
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

        // Issue refresh token and set cookie
        var ip = GetClientIp();
        var issueResult = await _refreshTokenService.IssueAsync(
            await _authService.GetActiveCustomerByEmailAsync(result.Customer.Email, cancellationToken)
                ?? throw new InvalidOperationException("Customer not found after login"),
            ip,
            cancellationToken);

        if (issueResult.Success)
        {
            SetRefreshCookie(issueResult.RawToken!);
        }

        return Ok(result);
    }

    /// <summary>
    /// Exchanges a valid refresh token for a new access token and a new refresh token.
    /// Requires the X-CSRF-Protection header.
    /// </summary>
    [HttpPost("refresh")]
    [AllowAnonymous]
    [EnableRateLimiting(AuthRateLimiterPolicy.PolicyName)]
    [ProducesResponseType(typeof(AuthResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status429TooManyRequests)]
    public async Task<IActionResult> Refresh(CancellationToken cancellationToken)
    {
        // CSRF check
        if (!Request.Headers.TryGetValue("X-CSRF-Protection", out var csrfValues) ||
            !csrfValues.Contains("1"))
        {
            return StatusCode(StatusCodes.Status403Forbidden, new ProblemDetails
            {
                Title = "CSRF validation failed.",
                Detail = "Missing or invalid X-CSRF-Protection header.",
                Status = StatusCodes.Status403Forbidden
            });
        }

        // Read refresh token from cookie
        var rawToken = Request.Cookies[_refreshTokenOptions.CookieName];
        if (string.IsNullOrWhiteSpace(rawToken))
        {
            return Unauthorized(new ProblemDetails
            {
                Title = "Invalid refresh token.",
                Detail = "Refresh token is missing.",
                Status = StatusCodes.Status401Unauthorized
            });
        }

        var ip = GetClientIp();
        var rotationResult = await _refreshTokenService.RotateAsync(rawToken, ip, cancellationToken);

        if (!rotationResult.Success)
        {
            return Unauthorized(new ProblemDetails
            {
                Title = "Invalid refresh token.",
                Detail = rotationResult.ErrorMessage ?? "Refresh token is invalid or expired.",
                Status = StatusCodes.Status401Unauthorized
            });
        }

        // Set new refresh cookie
        SetRefreshCookie(rotationResult.RawToken!);

        // Mint new access token
        var accessToken = _jwtTokenService.CreateAccessToken(rotationResult.Customer!);

        var response = new AuthResponse
        {
            AccessToken = accessToken.AccessToken,
            TokenType = "Bearer",
            ExpiresInSeconds = accessToken.ExpiresInSeconds,
            Customer = new CustomerSummaryResponse
            {
                Id = rotationResult.Customer!.Id,
                Email = rotationResult.Customer.Email,
                FirstName = rotationResult.Customer.FirstName,
                LastName = rotationResult.Customer.LastName,
                Role = rotationResult.Customer.Role
            }
        };

        return Ok(response);
    }

    /// <summary>
    /// Revokes the current refresh token and clears the cookie.
    /// Requires the X-CSRF-Protection header. Idempotent and not rate limited.
    /// </summary>
    [HttpPost("logout")]
    [AllowAnonymous]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public async Task<IActionResult> Logout(CancellationToken cancellationToken)
    {
        // CSRF check
        if (!Request.Headers.TryGetValue("X-CSRF-Protection", out var csrfValues) ||
            !csrfValues.Contains("1"))
        {
            return StatusCode(StatusCodes.Status403Forbidden, new ProblemDetails
            {
                Title = "CSRF validation failed.",
                Detail = "Missing or invalid X-CSRF-Protection header.",
                Status = StatusCodes.Status403Forbidden
            });
        }

        // Read refresh token from cookie and revoke it if present
        var rawToken = Request.Cookies[_refreshTokenOptions.CookieName];
        if (!string.IsNullOrWhiteSpace(rawToken))
        {
            await _refreshTokenService.RevokeAsync(rawToken, RefreshTokenRevocationReason.Logout, cancellationToken);
        }

        // Clear the cookie with matching options
        ClearRefreshCookie();

        return NoContent();
    }

    // ========== Private helpers ==========

    private string GetClientIp()
    {
        return HttpContext.Connection.RemoteIpAddress?.ToString() ?? string.Empty;
    }

    private void SetRefreshCookie(string rawToken)
    {
        var cookieOptions = new CookieOptions
        {
            HttpOnly = true,
            Secure = _refreshTokenOptions.Secure,
            SameSite = Enum.Parse<SameSiteMode>(_refreshTokenOptions.SameSite, ignoreCase: true),
            Path = _refreshTokenOptions.CookiePath,
            Expires = DateTimeOffset.UtcNow.AddDays(_refreshTokenOptions.LifetimeDays)
        };

        Response.Cookies.Append(_refreshTokenOptions.CookieName, rawToken, cookieOptions);
    }

    private void ClearRefreshCookie()
    {
        var cookieOptions = new CookieOptions
        {
            HttpOnly = true,
            Secure = _refreshTokenOptions.Secure,
            SameSite = Enum.Parse<SameSiteMode>(_refreshTokenOptions.SameSite, ignoreCase: true),
            Path = _refreshTokenOptions.CookiePath,
            Expires = DateTimeOffset.UtcNow.AddDays(-1)
        };

        Response.Cookies.Append(_refreshTokenOptions.CookieName, string.Empty, cookieOptions);
    }
}