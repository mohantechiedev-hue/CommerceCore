using CommerceCore.Api.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CommerceCore.Api.Data.Configurations;

/// <summary>
/// EF Core mapping for <see cref="Customer"/>.
/// </summary>
public class CustomerConfiguration : IEntityTypeConfiguration<Customer>
{
    private readonly DatabaseProvider _provider;

    public CustomerConfiguration(DatabaseProvider provider)
    {
        _provider = provider;
    }

    public void Configure(EntityTypeBuilder<Customer> builder)
    {
        builder.ToTable("Customers");

        builder.HasKey(c => c.Id);

        builder.Property(c => c.Email)
            .IsRequired()
            .HasMaxLength(256);

        builder.Property(c => c.FirstName)
            .IsRequired()
            .HasMaxLength(100);

        builder.Property(c => c.LastName)
            .IsRequired()
            .HasMaxLength(100);

        builder.Property(c => c.Phone)
            .HasMaxLength(20);

        // PBKDF2 hashes produced by PasswordHasher are short, but the column is
        // intentionally generous so a future algorithm change does not require
        // another migration.
        builder.Property(c => c.PasswordHash)
            .HasMaxLength(512);

        builder.Property(c => c.Role)
            .IsRequired()
            .HasMaxLength(50)
            .HasDefaultValue("Customer");

        // Index for role-based queries (for example, "list every admin").
        builder.HasIndex(c => c.Role)
            .HasDatabaseName("IX_Customers_Role");

        builder.Property(c => c.IsActive)
            .IsRequired();

        builder.Property(c => c.CreatedAtUtc)
            .IsRequired();

        // Email must be unique among ACTIVE customers.
        // The filter means a deactivated customer's email becomes available again.
        var activeFilter = _provider == DatabaseProvider.PostgreSql
            ? "\"IsActive\" = TRUE"
            : "[IsActive] = 1";

        builder.HasIndex(c => c.Email)
            .IsUnique()
            .HasFilter(activeFilter)
            .HasDatabaseName("IX_Customers_Email_Active");

        // Index for active customers queries
        builder.HasIndex(c => c.IsActive)
            .HasDatabaseName("IX_Customers_IsActive");

        // One-to-many: Customer -> Addresses
        builder.HasMany(c => c.Addresses)
            .WithOne(a => a.Customer)
            .HasForeignKey(a => a.CustomerId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}