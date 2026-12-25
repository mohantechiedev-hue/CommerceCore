using CommerceCore.Api.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CommerceCore.Api.Data.Configurations;

/// <summary>
/// EF Core mapping for <see cref="Order"/>.
/// </summary>
public class OrderConfiguration : IEntityTypeConfiguration<Order>
{
    private readonly DatabaseProvider _provider;

    public OrderConfiguration(DatabaseProvider provider)
    {
        _provider = provider;
    }

    public void Configure(EntityTypeBuilder<Order> builder)
    {
        builder.ToTable("Orders");

        builder.HasKey(o => o.Id);

        builder.Property(o => o.CustomerId)
            .IsRequired();

        builder.Property(o => o.Status)
            .IsRequired()
            .HasMaxLength(20)
            .HasDefaultValue(OrderStatus.Pending);

        builder.Property(o => o.Subtotal)
            .IsRequired()
            .HasColumnType("decimal(18,2)");

        builder.Property(o => o.CreatedAtUtc)
            .IsRequired();

        builder.Property(o => o.UpdatedAtUtc)
            .IsRequired();

        // Shipping address snapshot columns. Max lengths mirror the Address
        // entity, and all columns are nullable so pre-existing orders remain
        // valid without inventing an address for them.
        builder.Property(o => o.ShippingAddressLabel).HasMaxLength(50);
        builder.Property(o => o.ShippingStreet).HasMaxLength(200);
        builder.Property(o => o.ShippingCity).HasMaxLength(100);
        builder.Property(o => o.ShippingState).HasMaxLength(100);
        builder.Property(o => o.ShippingPostalCode).HasMaxLength(20);
        builder.Property(o => o.ShippingCountry).HasMaxLength(100);

        // RowVersion for optimistic concurrency.
        // PostgreSQL uses the built-in xmin system column via Npgsql.
        if (_provider == DatabaseProvider.PostgreSql)
        {
            builder.Ignore(o => o.RowVersion);
            builder.Property<uint>("xmin")
                .HasColumnType("xid")
                .ValueGeneratedOnAddOrUpdate()
                .IsConcurrencyToken();
        }
        else
        {
            builder.Property(o => o.RowVersion)
                .IsRequired()
                .IsRowVersion()
                .IsConcurrencyToken();
        }

        // Indexes for common queries
        builder.HasIndex(o => o.CustomerId)
            .HasDatabaseName("IX_Orders_CustomerId");

        builder.HasIndex(o => o.Status)
            .HasDatabaseName("IX_Orders_Status");

        // One-to-many: Order -> OrderItems
        builder.HasMany(o => o.Items)
            .WithOne(i => i.Order)
            .HasForeignKey(i => i.OrderId)
            .OnDelete(DeleteBehavior.Cascade);

        // Many-to-one: Order -> Customer (RESTRICT delete to preserve historical orders)
        builder.HasOne(o => o.Customer)
            .WithMany()
            .HasForeignKey(o => o.CustomerId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}