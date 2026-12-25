using CommerceCore.Api.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CommerceCore.Api.Data.Configurations;

/// <summary>
/// EF Core mapping for <see cref="CartItem"/>.
/// </summary>
public class CartItemConfiguration : IEntityTypeConfiguration<CartItem>
{
    private readonly DatabaseProvider _provider;

    public CartItemConfiguration(DatabaseProvider provider)
    {
        _provider = provider;
    }

    public void Configure(EntityTypeBuilder<CartItem> builder)
    {
        builder.ToTable("CartItems");

        builder.HasKey(i => i.Id);

        builder.Property(i => i.CartId)
            .IsRequired();

        builder.Property(i => i.ProductId)
            .IsRequired();

        builder.Property(i => i.Quantity)
            .IsRequired();

        builder.Property(i => i.UnitPrice)
            .IsRequired()
            .HasColumnType("decimal(18,2)");

        builder.Property(i => i.CreatedAtUtc)
            .IsRequired();

        // RowVersion for optimistic concurrency.
        // SQL Server maintains rowversion automatically. PostgreSQL uses its
        // xmin system column through the installed Npgsql provider instead.
        if (_provider == DatabaseProvider.PostgreSql)
        {
            builder.Ignore(i => i.RowVersion);
            builder.Property<uint>("xmin")
                .HasColumnType("xid")
                .ValueGeneratedOnAddOrUpdate()
                .IsConcurrencyToken();
        }
        else
        {
            builder.Property(i => i.RowVersion)
                .IsRequired()
                .IsRowVersion()
                .IsConcurrencyToken();
        }

        // Many-to-one: CartItem -> Cart
        builder.HasOne(i => i.Cart)
            .WithMany(c => c.Items)
            .HasForeignKey(i => i.CartId)
            .OnDelete(DeleteBehavior.Cascade);

        // Many-to-one: CartItem -> Product
        // Restrict delete: a product cannot be deleted while referenced by cart items.
        // This preserves historical cart data even if a product is deactivated.
        builder.HasOne(i => i.Product)
            .WithMany()
            .HasForeignKey(i => i.ProductId)
            .OnDelete(DeleteBehavior.Restrict);

        // Indexes for common queries
        builder.HasIndex(i => i.CartId)
            .HasDatabaseName("IX_CartItems_CartId");

        builder.HasIndex(i => i.ProductId)
            .HasDatabaseName("IX_CartItems_ProductId");

        // Unique index: one product per cart.
        // This enforces the deduplication business rule at the database level.
        builder.HasIndex(i => new { i.CartId, i.ProductId })
            .IsUnique()
            .HasDatabaseName("IX_CartItems_CartId_ProductId");
    }
}