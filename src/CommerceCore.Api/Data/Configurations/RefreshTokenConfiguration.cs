using CommerceCore.Api.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CommerceCore.Api.Data.Configurations;

/// <summary>
/// EF Core mapping for <see cref="RefreshToken"/>.
/// </summary>
public class RefreshTokenConfiguration : IEntityTypeConfiguration<RefreshToken>
{
    public void Configure(EntityTypeBuilder<RefreshToken> builder)
    {
        builder.ToTable("RefreshTokens");

        builder.HasKey(rt => rt.Id);

        builder.Property(rt => rt.CustomerId)
            .IsRequired();

        builder.Property(rt => rt.TokenHash)
            .IsRequired()
            .HasMaxLength(64);

        builder.Property(rt => rt.FamilyId)
            .IsRequired();

        builder.Property(rt => rt.CreatedAtUtc)
            .IsRequired();

        builder.Property(rt => rt.ExpiresAtUtc)
            .IsRequired();

        builder.Property(rt => rt.RevokedAtUtc)
            .IsRequired(false);

        builder.Property(rt => rt.ReplacedByTokenHash)
            .HasMaxLength(64)
            .IsRequired(false);

        builder.Property(rt => rt.RevocationReason)
            .HasMaxLength(32)
            .IsRequired(false);

        builder.Property(rt => rt.CreatedByIp)
            .HasMaxLength(45)
            .IsRequired(false);

        // Unique index on token hash for fast lookup
        builder.HasIndex(rt => rt.TokenHash)
            .IsUnique()
            .HasDatabaseName("UX_RefreshTokens_TokenHash");

        // Index for finding all tokens in a family for a customer
        builder.HasIndex(rt => new { rt.CustomerId, rt.FamilyId })
            .HasDatabaseName("IX_RefreshTokens_CustomerId_FamilyId");

        // Index for cleanup of expired tokens
        builder.HasIndex(rt => rt.ExpiresAtUtc)
            .HasDatabaseName("IX_RefreshTokens_ExpiresAtUtc");

        // Index for logout and session listing
        builder.HasIndex(rt => new { rt.CustomerId, rt.RevokedAtUtc })
            .HasDatabaseName("IX_RefreshTokens_CustomerId_RevokedAtUtc");

        // One-to-many: Customer -> RefreshTokens (cascade delete matches Addresses)
        builder.HasOne(rt => rt.Customer)
            .WithMany(c => c.RefreshTokens)
            .HasForeignKey(rt => rt.CustomerId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}