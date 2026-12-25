using CommerceCore.Api.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CommerceCore.Api.Data.Configurations;

/// <summary>
/// EF Core mapping for <see cref="Category"/>. Keeping the mapping in its own
/// class keeps <see cref="AppDbContext"/> small as the model grows.
/// </summary>
public class CategoryConfiguration : IEntityTypeConfiguration<Category>
{
    private readonly DatabaseProvider _provider;

    public CategoryConfiguration(DatabaseProvider provider)
    {
        _provider = provider;
    }

    public void Configure(EntityTypeBuilder<Category> builder)
    {
        builder.ToTable("Categories");

        builder.HasKey(c => c.Id);

        builder.Property(c => c.Name)
            .IsRequired()
            .HasMaxLength(100);

        builder.Property(c => c.Description)
            .HasMaxLength(500);

        builder.Property(c => c.IsActive)
            .IsRequired();

        // Names must be unique among ACTIVE categories. The filter means a
        // deactivated category's name becomes available again.
        // SQL Server's default collation is case-insensitive, so "Books" and
        // "books" are treated as duplicates.
        //
        // PostgreSQL's default collation is case-sensitive. Its migration
        // creates a case-insensitive partial unique index on lower("Name")
        // instead of relying on this model index.
        if (_provider != DatabaseProvider.PostgreSql)
        {
            builder.HasIndex(c => c.Name)
                .IsUnique()
                .HasFilter("[IsActive] = 1");
        }
    }
}
