using CommerceCore.Api.Data;
using CommerceCore.Api.Models;
using CommerceCore.Api.Security;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace CommerceCore.Api.Services;

/// <summary>
/// One-time bootstrap to create the first admin account from configuration.
/// Runs at startup if AdminBootstrap:Email and AdminBootstrap:Password are both set.
/// </summary>
public static class AdminBootstrapper
{
    /// <summary>
    /// Runs the bootstrap logic. Safe to call multiple times; no-op if an admin already exists
    /// or if configuration is not set.
    /// </summary>
    public static async Task RunAsync(IServiceProvider services, ILogger logger)
    {
        var options = services.GetRequiredService<IOptions<AdminBootstrapOptions>>().Value;

        var emailSet = !string.IsNullOrWhiteSpace(options.Email);
        var passwordSet = !string.IsNullOrWhiteSpace(options.Password);

        if (!emailSet && !passwordSet)
        {
            // Normal case: bootstrap disabled
            return;
        }

        if (!emailSet || !passwordSet)
        {
            var missing = !emailSet ? "Email" : "Password";
            var msg = $"AdminBootstrap:{missing} is set but the other is missing. Both are required. Remove both to disable bootstrap.";
            logger.LogError(msg);
            throw new InvalidOperationException(msg);
        }

        // Validate password strength
        if (!AdminBootstrapPasswordValidator.TryValidate(options.Password, out var error))
        {
            var msg = $"AdminBootstrap password validation failed: {error}";
            logger.LogError(msg);
            throw new InvalidOperationException(msg);
        }

        using var scope = services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var hasher = scope.ServiceProvider.GetRequiredService<IPasswordHasher<Customer>>();

        // Check if an active admin already exists
        var adminExists = await db.Customers
            .AnyAsync(c => c.Role == Roles.Admin && c.IsActive);

        if (adminExists)
        {
            logger.LogWarning("Admin bootstrap skipped: an active admin already exists. Remove AdminBootstrap settings.");
            return;
        }

        var normalizedEmail = options.Email.Trim().ToLowerInvariant();

        // Validate email format
        var emailValidator = new System.ComponentModel.DataAnnotations.EmailAddressAttribute();
        if (!emailValidator.IsValid(normalizedEmail))
        {
            var msg = "AdminBootstrap:Email is not a valid email address.";
            logger.LogError(msg);
            throw new InvalidOperationException(msg);
        }

        var admin = new Customer
        {
            Email = normalizedEmail,
            FirstName = "Admin",
            LastName = "User",
            IsActive = true,
            CreatedAtUtc = DateTime.UtcNow,
            Role = Roles.Admin
        };

        admin.PasswordHash = hasher.HashPassword(admin, options.Password);

        db.Customers.Add(admin);

        try
        {
            await db.SaveChangesAsync();
            // Log only the database id: an email address is personal data and
            // does not belong in routine operational logs.
            logger.LogInformation("Admin bootstrap created admin (Id={AdminId})", admin.Id);
        }
        catch (DbUpdateException exception) when (UniqueConstraintErrorHelper.IsUniqueConstraintViolation(exception, "IX_Customers_Email_Active"))
        {
            // Race: another instance created an admin first
            var stillNoAdmin = !await db.Customers.AnyAsync(c => c.Role == Roles.Admin && c.IsActive);
            if (stillNoAdmin)
            {
                logger.LogError("Admin bootstrap failed due to database error and no admin exists.");
                throw;
            }
            logger.LogWarning("Admin bootstrap race detected: another instance created the admin first.");
        }
    }
}