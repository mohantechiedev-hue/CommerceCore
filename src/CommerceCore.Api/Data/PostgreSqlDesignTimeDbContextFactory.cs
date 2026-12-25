using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace CommerceCore.Api.Data;

/// <summary>
/// Explicit PostgreSQL design-time context. It requires
/// Database:Provider=PostgreSql, so PostgreSQL migrations cannot be generated
/// or applied by accident with the default SQL Server configuration.
/// </summary>
public sealed class PostgreSqlDesignTimeDbContextFactory
    : IDesignTimeDbContextFactory<PostgreSqlAppDbContext>
{
    public PostgreSqlAppDbContext CreateDbContext(string[] args)
    {
        var configuration = DesignTimeConfiguration.Build();
        var provider = DesignTimeConfiguration.ResolveProvider(
            configuration,
            DatabaseProvider.PostgreSql);
        var connectionString = DesignTimeConfiguration.RequireConnectionString(configuration);

        var options = new DbContextOptionsBuilder<PostgreSqlAppDbContext>();
        DatabaseProviderConfiguration.Configure(options, provider, connectionString);
        return new PostgreSqlAppDbContext(options.Options);
    }
}
