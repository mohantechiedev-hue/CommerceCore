using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;

namespace CommerceCore.Api.Data;

/// <summary>
/// Database providers supported by CommerceCore. SQL Server remains the
/// default when no provider is configured.
/// </summary>
public enum DatabaseProvider
{
    SqlServer,
    PostgreSql
}

/// <summary>
/// Central provider selection and EF Core registration. Keeping provider
/// choices in one place prevents SQL Server and PostgreSQL options from
/// drifting apart between the API, design-time tools and tests.
/// </summary>
public static class DatabaseProviderConfiguration
{
    public const string ConfigurationKey = "Database:Provider";
    public const string SqlServerName = "SqlServer";
    public const string PostgreSqlName = "PostgreSql";

    /// <summary>
    /// Resolves the configured database provider. A missing setting means SQL
    /// Server, preserving the existing default deployment behaviour.
    /// </summary>
    public static DatabaseProvider Resolve(
        IConfiguration configuration,
        bool defaultWhenMissing = true)
    {
        var configured = configuration[ConfigurationKey];

        if (string.IsNullOrWhiteSpace(configured))
        {
            if (defaultWhenMissing)
            {
                return DatabaseProvider.SqlServer;
            }

            throw new InvalidOperationException(
                $"Database provider is not configured. Set '{ConfigurationKey}' to " +
                $"'{SqlServerName}' or '{PostgreSqlName}'.");
        }

        var value = configured.Trim();
        if (value.Equals(SqlServerName, StringComparison.OrdinalIgnoreCase))
        {
            return DatabaseProvider.SqlServer;
        }

        if (value.Equals(PostgreSqlName, StringComparison.OrdinalIgnoreCase))
        {
            return DatabaseProvider.PostgreSql;
        }

        // Never echo the value in case an environment variable was populated
        // with a connection string or another secret by mistake.
        throw new InvalidOperationException(
            $"Unsupported database provider configured in '{ConfigurationKey}'. " +
            $"Use '{SqlServerName}' or '{PostgreSqlName}'.");
    }

    public static string ToConfigurationValue(DatabaseProvider provider)
    {
        return provider switch
        {
            DatabaseProvider.SqlServer => SqlServerName,
            DatabaseProvider.PostgreSql => PostgreSqlName,
            _ => throw new ArgumentOutOfRangeException(nameof(provider), provider, "Unsupported database provider.")
        };
    }

    /// <summary>
    /// Applies the provider-specific EF Core options, including transient
    /// retry and command timeout settings.
    /// </summary>
    public static void Configure(
        DbContextOptionsBuilder options,
        DatabaseProvider provider,
        string connectionString)
    {
        ArgumentNullException.ThrowIfNull(options);
        ArgumentException.ThrowIfNullOrWhiteSpace(connectionString);

        switch (provider)
        {
            case DatabaseProvider.SqlServer:
                options.UseSqlServer(connectionString, sqlServer =>
                {
                    sqlServer.EnableRetryOnFailure(
                        maxRetryCount: 3,
                        maxRetryDelay: TimeSpan.FromSeconds(5),
                        errorNumbersToAdd: null);
                    sqlServer.CommandTimeout(30);
                });
                break;

            case DatabaseProvider.PostgreSql:
                options.UseNpgsql(connectionString, npgsql =>
                {
                    npgsql.MigrationsHistoryTable("__EFMigrationsHistory_PostgreSql");
                    npgsql.EnableRetryOnFailure(
                        maxRetryCount: 3,
                        maxRetryDelay: TimeSpan.FromSeconds(5),
                        errorCodesToAdd: null);
                    npgsql.CommandTimeout(30);
                });
                break;

            default:
                throw new ArgumentOutOfRangeException(nameof(provider), provider, "Unsupported database provider.");
        }
    }

    /// <summary>
    /// Registers <see cref="AppDbContext"/> for the selected provider.
    /// PostgreSQL uses <see cref="PostgreSqlAppDbContext"/> so its migration
    /// set and migration history stay completely separate from SQL Server.
    /// </summary>
    public static IServiceCollection AddCommerceCoreDatabase(
        this IServiceCollection services,
        DatabaseProvider provider,
        string connectionString)
    {
        ArgumentNullException.ThrowIfNull(services);

        if (provider == DatabaseProvider.PostgreSql)
        {
            services.AddDbContext<PostgreSqlAppDbContext>(options =>
                Configure(options, DatabaseProvider.PostgreSql, connectionString));

            // Business services keep depending on AppDbContext. Resolving it
            // returns the PostgreSQL-backed context.
            services.AddScoped<AppDbContext>(serviceProvider =>
                serviceProvider.GetRequiredService<PostgreSqlAppDbContext>());
        }
        else
        {
            services.AddDbContext<AppDbContext>(options =>
                Configure(options, DatabaseProvider.SqlServer, connectionString));
        }

        return services;
    }
}
