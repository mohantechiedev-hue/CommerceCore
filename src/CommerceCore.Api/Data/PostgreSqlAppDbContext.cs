using Microsoft.EntityFrameworkCore;

namespace CommerceCore.Api.Data;

/// <summary>
/// PostgreSQL-specific context. It shares the same entities and business
/// services as <see cref="AppDbContext"/>, but gives PostgreSQL its own model
/// cache key, migration set and migration history table.
/// </summary>
public class PostgreSqlAppDbContext : AppDbContext
{
    public PostgreSqlAppDbContext(DbContextOptions<PostgreSqlAppDbContext> options)
        : base(options)
    {
    }

    protected override DatabaseProvider Provider => DatabaseProvider.PostgreSql;
}
