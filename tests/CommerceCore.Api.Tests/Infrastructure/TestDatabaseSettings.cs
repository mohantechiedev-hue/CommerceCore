using CommerceCore.Api.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace CommerceCore.Api.Tests.Infrastructure;

/// <summary>
/// Selects the test database provider without weakening the existing SQL
/// Server defaults. The whole backend suite runs against SQL Server by default
/// and against a disposable PostgreSQL server when
/// COMMERCECORE_TEST_PROVIDER=PostgreSql.
/// </summary>
internal static class TestDatabaseSettings
{
    public static DatabaseProvider Provider { get; } = ResolveProvider();

    public static string ProviderName =>
        DatabaseProviderConfiguration.ToConfigurationValue(Provider);

    public static string PlaceholderConnectionString => Provider == DatabaseProvider.PostgreSql
        ? "Host=127.0.0.1;Port=1;Database=CommerceCoreTests_Placeholder;Username=placeholder;Password=not-used"
        : "Server=(localdb)\\MSSQLLocalDB;Database=CommerceCoreTests_Placeholder;Trusted_Connection=True;TrustServerCertificate=True";

    public static string CreateIsolatedConnectionString(string databaseName)
    {
        if (Provider == DatabaseProvider.PostgreSql)
        {
            // The configuration points at a disposable server and database
            // (normally the "postgres" maintenance database). Only the database
            // name is replaced for each test factory.
            var builder = CreatePostgreSqlBaseConnectionStringBuilder();
            builder.Database = databaseName;
            return builder.ConnectionString;
        }

        // Local development defaults to LocalDB (Windows only). CI (or any
        // other development machine) can point the suite at a real SQL
        // Server instance instead. The database name stays unique per
        // factory, so the isolation guard in ApiFactory still applies.
        var server = Environment.GetEnvironmentVariable("COMMERCECORE_TEST_SQLSERVER");

        if (!string.IsNullOrWhiteSpace(server))
        {
            var user = Environment.GetEnvironmentVariable("COMMERCECORE_TEST_SQL_USER") ?? "sa";
            var password = Environment.GetEnvironmentVariable("COMMERCECORE_TEST_SQL_PASSWORD") ?? string.Empty;

            var builder = new Microsoft.Data.SqlClient.SqlConnectionStringBuilder
            {
                DataSource = server,
                InitialCatalog = databaseName,
                UserID = user,
                Password = password,
                Encrypt = true,
                TrustServerCertificate = true,
                ConnectTimeout = 30
            };

            return builder.ConnectionString;
        }

        return $"Server=(localdb)\\MSSQLLocalDB;Database={databaseName};Trusted_Connection=True;TrustServerCertificate=true";
    }

    public static void ConfigureOptions(DbContextOptionsBuilder options, string connectionString)
    {
        DatabaseProviderConfiguration.Configure(options, Provider, connectionString);
    }

    public static void RegisterDbContext(IServiceCollection services, string connectionString)
    {
        services.AddCommerceCoreDatabase(Provider, connectionString);
    }

    private static Npgsql.NpgsqlConnectionStringBuilder CreatePostgreSqlBaseConnectionStringBuilder()
    {
        var configured = Environment.GetEnvironmentVariable("COMMERCECORE_TEST_POSTGRES");
        if (!string.IsNullOrWhiteSpace(configured))
        {
            return new Npgsql.NpgsqlConnectionStringBuilder(configured);
        }

        // CI keeps the password in its own variable so the connection-string
        // builder escapes it; passwords never have to be embedded in a
        // connection string manually. All values target a disposable server.
        var username = Environment.GetEnvironmentVariable("COMMERCECORE_TEST_POSTGRES_USER");
        var password = Environment.GetEnvironmentVariable("COMMERCECORE_TEST_POSTGRES_PASSWORD");
        if (string.IsNullOrWhiteSpace(username) || string.IsNullOrWhiteSpace(password))
        {
            throw new InvalidOperationException(
                "COMMERCECORE_TEST_PROVIDER=PostgreSql requires either " +
                "COMMERCECORE_TEST_POSTGRES (a disposable PostgreSQL connection string) or " +
                "COMMERCECORE_TEST_POSTGRES_USER and COMMERCECORE_TEST_POSTGRES_PASSWORD.");
        }

        var portValue = Environment.GetEnvironmentVariable("COMMERCECORE_TEST_POSTGRES_PORT");
        var port = 5432;
        if (!string.IsNullOrWhiteSpace(portValue) &&
            (!int.TryParse(portValue, out port) || port is < 1 or > 65535))
        {
            throw new InvalidOperationException(
                "COMMERCECORE_TEST_POSTGRES_PORT must be an integer between 1 and 65535.");
        }

        return new Npgsql.NpgsqlConnectionStringBuilder
        {
            Host = Environment.GetEnvironmentVariable("COMMERCECORE_TEST_POSTGRES_HOST")
                ?? "127.0.0.1",
            Port = port,
            Username = username,
            Password = password,
            Database = Environment.GetEnvironmentVariable("COMMERCECORE_TEST_POSTGRES_DATABASE")
                ?? "postgres"
        };
    }

    private static DatabaseProvider ResolveProvider()
    {
        var configured = Environment.GetEnvironmentVariable("COMMERCECORE_TEST_PROVIDER");
        if (string.IsNullOrWhiteSpace(configured) ||
            configured.Equals(DatabaseProviderConfiguration.SqlServerName, StringComparison.OrdinalIgnoreCase))
        {
            return DatabaseProvider.SqlServer;
        }

        if (configured.Equals(DatabaseProviderConfiguration.PostgreSqlName, StringComparison.OrdinalIgnoreCase))
        {
            return DatabaseProvider.PostgreSql;
        }

        throw new InvalidOperationException(
            "Unsupported COMMERCECORE_TEST_PROVIDER. Use 'SqlServer' or 'PostgreSql'.");
    }
}
