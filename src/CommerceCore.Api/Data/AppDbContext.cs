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
/// Each DbSet maps one table. Entity configurations in this assembly are
/// applied automatically rather than registered one by one.
/// </para>
/// </summary>
public class AppDbContext : DbContext
{
    public AppDbContext(DbContextOptions<AppDbContext> options)
        : base(options)
    {
    }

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

        // Picks up every IEntityTypeConfiguration in this assembly, so new
        // modules only need to add their own configuration class.
        modelBuilder.ApplyConfigurationsFromAssembly(typeof(AppDbContext).Assembly);
    }
}
