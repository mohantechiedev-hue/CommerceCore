using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace CommerceCore.Api.Data;

/// <summary>
/// Explicit SQL Server design-time context. SQL Server remains the default,
/// but selecting the PostgreSQL provider prevents this factory from running.
/// </summary>
public sealed class SqlServerDesignTimeDbContextFactory
    : IDesignTimeDbContextFactory<AppDbContext>
{
    public AppDbContext CreateDbContext(string[] args)
    {
        var configuration = DesignTimeConfiguration.Build();
        var provider = DesignTimeConfiguration.ResolveProvider(
            configuration,
            DatabaseProvider.SqlServer);
        var connectionString = DesignTimeConfiguration.RequireConnectionString(configuration);

        var options = new DbContextOptionsBuilder<AppDbContext>();
        DatabaseProviderConfiguration.Configure(options, provider, connectionString);
        return new AppDbContext(options.Options);
    }
}
