using Microsoft.EntityFrameworkCore;

namespace CommerceCore.Api.Data;

/// <summary>
/// The EF Core database context for CommerceCore.
/// <para>
/// A DbContext represents a session with the database: it exposes queries,
/// tracks changes, and saves them in one unit of work.
/// </para>
/// <para>
/// DbSet properties (one per table) are added as each module is implemented.
/// The first one arrives with the Categories module in Phase 2.
/// </para>
/// </summary>
public class AppDbContext : DbContext
{
    public AppDbContext(DbContextOptions<AppDbContext> options)
        : base(options)
    {
    }
}
