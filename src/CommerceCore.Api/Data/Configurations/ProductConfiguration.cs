using CommerceCore.Api.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CommerceCore.Api.Data.Configurations;

/// <summary>
/// EF Core mapping for <see cref="Product"/>. Keeping the mapping in its own
/// class keeps <see cref="AppDbContext"/> small as the model grows.
/// </summary>
public class ProductConfiguration : IEntityTypeConfiguration<Product>
{
    private readonly DatabaseProvider _provider;

    public ProductConfiguration(DatabaseProvider provider)
    {
        _provider = provider;
    }

    public void Configure(EntityTypeBuilder<Product> builder)
    {
        builder.ToTable("Products");

        builder.HasKey(p => p.Id);

        builder.Property(p => p.Name)
            .IsRequired()
            .HasMaxLength(200);

        builder.Property(p => p.Description)
            .HasMaxLength(2000);

        builder.Property(p => p.Sku)
            .IsRequired()
            .HasMaxLength(50);

        builder.Property(p => p.Price)
            .IsRequired()
            .HasColumnType("decimal(18,2)");

        builder.Property(p => p.StockQuantity)
            .IsRequired()
            .HasDefaultValue(0);

        builder.Property(p => p.CategoryId)
            .IsRequired();

        // Generated file name only (GUID + extension). Null means no image.
        builder.Property(p => p.ImageFileName)
            .HasMaxLength(260);

        builder.Property(p => p.IsActive)
            .IsRequired()
            .HasDefaultValue(true);

        var createdAtDefault = _provider == DatabaseProvider.PostgreSql
            ? "now()"
            : "SYSUTCDATETIME()";

        builder.Property(p => p.CreatedAtUtc)
            .IsRequired()
            .HasDefaultValueSql(createdAtDefault);

        // Navigation property - one category, many products
        builder.HasOne(p => p.Category)
            .WithMany()
            .HasForeignKey(p => p.CategoryId)
            .OnDelete(DeleteBehavior.Restrict);

        // Filtered unique index: SKU unique among ACTIVE products only
        // This allows reusing a SKU after the product is deactivated
        var activeFilter = _provider == DatabaseProvider.PostgreSql
            ? "\"IsActive\" = TRUE"
            : "[IsActive] = 1";

        builder.HasIndex(p => p.Sku)
            .IsUnique()
            .HasFilter(activeFilter);

        // Indexes for common queries
        builder.HasIndex(p => p.CategoryId);
        builder.HasIndex(p => p.IsActive);
    }
}