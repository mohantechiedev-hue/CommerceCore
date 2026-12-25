using CommerceCore.Api.Data;
using CommerceCore.Api.Dtos.Auth;
using CommerceCore.Api.Exceptions;
using CommerceCore.Api.Models;
using CommerceCore.Api.Security;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace CommerceCore.Api.Services;

/// <summary>
/// Authentication business rules.
/// <para>
/// Passwords are hashed with ASP.NET Core's <see cref="PasswordHasher{TUser}"/>,
/// which uses PBKDF2 with a random salt per password. A hash never leaves the
/// database and is never included in a response.
/// </para>
/// </summary>
public class AuthService : IAuthService
{
    private readonly AppDbContext _db;
    private readonly IPasswordHasher<Customer> _passwordHasher;
    private readonly IJwtTokenService _tokenService;

    public AuthService(
        AppDbContext db,
        IPasswordHasher<Customer> passwordHasher,
        IJwtTokenService tokenService)
    {
        _db = db;
        _passwordHasher = passwordHasher;
        _tokenService = tokenService;
    }

    public async Task<AuthResponse> RegisterAsync(
        RegisterRequest request,
        CancellationToken cancellationToken = default)
    {
        var email = NormalizeEmail(request.Email);

        if (await EmailExistsAsync(email, cancellationToken))
        {
            throw new DuplicateCustomerEmailException(email);
        }

        var customer = new Customer
        {
            Email = email,
            FirstName = request.FirstName.Trim(),
            LastName = request.LastName.Trim(),
            Phone = NormalizePhone(request.Phone),
            Role = Roles.Customer, // hard-coded: registration can never grant Admin
            IsActive = true,
            CreatedAtUtc = DateTime.UtcNow
        };

        customer.PasswordHash = _passwordHasher.HashPassword(customer, request.Password);

        _db.Customers.Add(customer);

        try
        {
            await _db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException exception) when (UniqueConstraintErrorHelper.IsUniqueConstraintViolation(exception, "IX_Customers_Email_Active"))
        {
            // Two simultaneous registrations can both pass the check above.
            // The filtered unique index rejects the second insert; report it
            // as the same conflict so behaviour is consistent.
            throw new DuplicateCustomerEmailException(email);
        }

        return BuildAuthResponse(customer);
    }

    public async Task<AuthResponse?> LoginAsync(
        LoginRequest request,
        CancellationToken cancellationToken = default)
    {
        var email = NormalizeEmail(request.Email);

        var customer = await _db.Customers
            .FirstOrDefaultAsync(c => c.IsActive && c.Email == email, cancellationToken);

        // Unknown email, inactive account, and an account with no password set
        // all return the same null so the API cannot be used to enumerate users.
        if (customer?.PasswordHash is null)
        {
            return null;
        }

        var verification = _passwordHasher.VerifyHashedPassword(
            customer,
            customer.PasswordHash,
            request.Password);

        if (verification == PasswordVerificationResult.Failed)
        {
            return null;
        }

        if (verification == PasswordVerificationResult.SuccessRehashNeeded)
        {
            // The hashing algorithm's parameters changed; upgrade the stored hash.
            customer.PasswordHash = _passwordHasher.HashPassword(customer, request.Password);
            await _db.SaveChangesAsync(cancellationToken);
        }

        return BuildAuthResponse(customer);
    }

    public Task<Customer?> GetActiveCustomerByEmailAsync(
        string email,
        CancellationToken cancellationToken = default)
    {
        var normalized = NormalizeEmail(email);
        return _db.Customers.FirstOrDefaultAsync(
            c => c.IsActive && c.Email == normalized,
            cancellationToken);
    }

    public async Task<ChangePasswordResult> ChangePasswordAsync(
        int customerId,
        ChangePasswordRequest request,
        CancellationToken cancellationToken = default)
    {
        var customer = await _db.Customers
            .FirstOrDefaultAsync(c => c.Id == customerId && c.IsActive, cancellationToken);

        if (customer is null)
        {
            return ChangePasswordResult.NotFound;
        }

        if (customer.PasswordHash is null)
        {
            return ChangePasswordResult.PasswordNotSet;
        }

        var verification = _passwordHasher.VerifyHashedPassword(
            customer,
            customer.PasswordHash,
            request.CurrentPassword);

        if (verification == PasswordVerificationResult.Failed)
        {
            return ChangePasswordResult.IncorrectCurrentPassword;
        }

        customer.PasswordHash = _passwordHasher.HashPassword(customer, request.NewPassword);
        await _db.SaveChangesAsync(cancellationToken);

        return ChangePasswordResult.Success;
    }

    public async Task<bool> SetPasswordAsync(
        int customerId,
        SetPasswordRequest request,
        string requiredRole,
        CancellationToken cancellationToken = default)
    {
        var customer = await _db.Customers
            .FirstOrDefaultAsync(
                c => c.Id == customerId && c.IsActive && c.Role == requiredRole,
                cancellationToken);

        if (customer is null)
        {
            return false;
        }

        customer.PasswordHash = _passwordHasher.HashPassword(customer, request.NewPassword);
        await _db.SaveChangesAsync(cancellationToken);

        return true;
    }

    // ========== Private Helpers ==========

    private Task<bool> EmailExistsAsync(string email, CancellationToken cancellationToken)
    {
        return _db.Customers.AnyAsync(c => c.IsActive && c.Email == email, cancellationToken);
    }

    private AuthResponse BuildAuthResponse(Customer customer)
    {
        var token = _tokenService.CreateAccessToken(customer);

        return new AuthResponse
        {
            AccessToken = token.AccessToken,
            ExpiresInSeconds = token.ExpiresInSeconds,
            Customer = new CustomerSummaryResponse
            {
                Id = customer.Id,
                Email = customer.Email,
                FirstName = customer.FirstName,
                LastName = customer.LastName,
                Role = customer.Role
            }
        };
    }

    private static string NormalizeEmail(string email) => email.Trim().ToLowerInvariant();

    private static string? NormalizePhone(string? phone)
    {
        return string.IsNullOrWhiteSpace(phone) ? null : phone.Trim();
    }
}
