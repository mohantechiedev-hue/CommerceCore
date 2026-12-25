using CommerceCore.Api.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CommerceCore.Api.Data.Configurations;

/// <summary>
/// EF Core mapping for <see cref="Address"/>.
/// </summary>
public class AddressConfiguration : IEntityTypeConfiguration<Address>
{
    private readonly DatabaseProvider _provider;

    public AddressConfiguration(DatabaseProvider provider)
    {
        _provider = provider;
    }

    public void Configure(EntityTypeBuilder<Address> builder)
    {
        builder.ToTable("Addresses");

        builder.HasKey(a => a.Id);

        builder.Property(a => a.CustomerId)
            .IsRequired();

        builder.Property(a => a.Label)
            .IsRequired()
            .HasMaxLength(50);

        builder.Property(a => a.Street)
            .IsRequired()
            .HasMaxLength(200);

        builder.Property(a => a.City)
            .IsRequired()
            .HasMaxLength(100);

        builder.Property(a => a.State)
            .IsRequired()
            .HasMaxLength(100);

        builder.Property(a => a.PostalCode)
            .IsRequired()
            .HasMaxLength(20);

        builder.Property(a => a.Country)
            .IsRequired()
            .HasMaxLength(100)
            .HasDefaultValue("India");

        builder.Property(a => a.IsDefault)
            .IsRequired()
            .HasDefaultValue(false);

        builder.Property(a => a.CreatedAtUtc)
            .IsRequired();

        // Index for address lookups by customer
        builder.HasIndex(a => a.CustomerId)
            .HasDatabaseName("IX_Addresses_CustomerId");

        // Only ONE default address per customer (among active addresses).
        // This is a filtered unique index: only one row per CustomerId can have IsDefault = 1.
        var defaultFilter = _provider == DatabaseProvider.PostgreSql
            ? "\"IsDefault\" = TRUE"
            : "[IsDefault] = 1";

        builder.HasIndex(a => new { a.CustomerId, a.IsDefault })
            .IsUnique()
            .HasFilter(defaultFilter)
            .HasDatabaseName("IX_Addresses_CustomerId_IsDefault_Active");
    }
}