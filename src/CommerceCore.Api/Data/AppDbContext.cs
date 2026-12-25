using CommerceCore.Api.Data.Configurations;
using CommerceCore.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace CommerceCore.Api.Data;

/// <summary>
/// The EF Core database context for CommerceCore.
/// <para>
/// A DbContext represents a session with the database: it exposes queries,
/// tracks changes, and saves them in one unit of work.
/// </para>
/// <para>
/// Each DbSet maps one table. The entity configurations are applied
/// explicitly so the selected database provider can choose provider-specific
/// mappings where SQL Server and PostgreSQL genuinely differ.
/// </para>
/// </summary>
public class AppDbContext : DbContext
{
    public AppDbContext(DbContextOptions options)
        : base(options)
    {
    }

    /// <summary>
    /// SQL Server is the default so existing SQL Server migrations and
    /// deployments keep the exact same model.
    /// </summary>
    protected virtual DatabaseProvider Provider => DatabaseProvider.SqlServer;

    public DbSet<Category> Categories => Set<Category>();

    public DbSet<Product> Products => Set<Product>();

    public DbSet<Customer> Customers => Set<Customer>();

    public DbSet<Address> Addresses => Set<Address>();

    public DbSet<Cart> Carts => Set<Cart>();

    public DbSet<CartItem> CartItems => Set<CartItem>();

    public DbSet<Order> Orders => Set<Order>();

    public DbSet<OrderItem> OrderItems => Set<OrderItem>();

    public DbSet<RefreshToken> RefreshTokens => Set<RefreshToken>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        modelBuilder.ApplyConfiguration(new AddressConfiguration(Provider));
        modelBuilder.ApplyConfiguration(new CartConfiguration());
        modelBuilder.ApplyConfiguration(new CartItemConfiguration(Provider));
        modelBuilder.ApplyConfiguration(new CategoryConfiguration(Provider));
        modelBuilder.ApplyConfiguration(new CustomerConfiguration(Provider));
        modelBuilder.ApplyConfiguration(new OrderConfiguration(Provider));
        modelBuilder.ApplyConfiguration(new OrderItemConfiguration());
        modelBuilder.ApplyConfiguration(new ProductConfiguration(Provider));
        modelBuilder.ApplyConfiguration(new RefreshTokenConfiguration());
    }
}
