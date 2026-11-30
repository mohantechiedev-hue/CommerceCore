using CommerceCore.Api.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CommerceCore.Api.Data.Configurations;

/// <summary>
/// EF Core mapping for <see cref="Cart"/>.
/// </summary>
public class CartConfiguration : IEntityTypeConfiguration<Cart>
{
    public void Configure(EntityTypeBuilder<Cart> builder)
    {
        builder.ToTable("Carts");

        builder.HasKey(c => c.Id);

        builder.Property(c => c.CustomerId)
            .IsRequired();

        builder.Property(c => c.CreatedAtUtc)
            .IsRequired();

        // One customer has exactly one cart.
        // This unique index enforces the business rule at the database level.
        builder.HasIndex(c => c.CustomerId)
            .IsUnique()
            .HasDatabaseName("IX_Carts_CustomerId");

        // One-to-many: Cart -> CartItems
        builder.HasMany(c => c.Items)
            .WithOne(i => i.Cart)
            .HasForeignKey(i => i.CartId)
            .OnDelete(DeleteBehavior.Cascade);

        // One-to-one: Cart -> Customer (navigation only, FK is on Cart)
        builder.HasOne(c => c.Customer)
            .WithOne()
            .HasForeignKey<Cart>(c => c.CustomerId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}