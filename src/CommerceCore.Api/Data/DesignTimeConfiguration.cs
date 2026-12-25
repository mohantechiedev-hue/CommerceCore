using Microsoft.Extensions.Configuration;

namespace CommerceCore.Api.Data;

/// <summary>
/// Configuration helpers used only by EF Core design-time tools.
/// </summary>
public static class DesignTimeConfiguration
{
    public static IConfiguration Build()
    {
        var environment = Environment.GetEnvironmentVariable("ASPNETCORE_ENVIRONMENT")
            ?? "Development";

        return new ConfigurationBuilder()
            .SetBasePath(AppContext.BaseDirectory)
            .AddJsonFile("appsettings.json", optional: true)
            .AddJsonFile($"appsettings.{environment}.json", optional: true)
            .AddUserSecrets<Program>(optional: true)
            .AddEnvironmentVariables()
            .Build();
    }

    public static DatabaseProvider ResolveProvider(
        IConfiguration configuration,
        DatabaseProvider expected)
    {
        var configured = configuration[DatabaseProviderConfiguration.ConfigurationKey];
        if (expected == DatabaseProvider.PostgreSql && string.IsNullOrWhiteSpace(configured))
        {
            throw new InvalidOperationException(
                $"PostgreSQL migrations require '{DatabaseProviderConfiguration.ConfigurationKey}=" +
                $"{DatabaseProviderConfiguration.PostgreSqlName}' to be set explicitly.");
        }

        var provider = DatabaseProviderConfiguration.Resolve(configuration);
        if (provider != expected)
        {
            throw new InvalidOperationException(
                $"The selected design-time context expects " +
                $"'{DatabaseProviderConfiguration.ToConfigurationValue(expected)}', but " +
                $"'{DatabaseProviderConfiguration.ConfigurationKey}' selects " +
                $"'{DatabaseProviderConfiguration.ToConfigurationValue(provider)}'. " +
                "Refusing to run migrations against the wrong database provider.");
        }

        return provider;
    }

    public static string RequireConnectionString(IConfiguration configuration)
    {
        var connectionString = configuration.GetConnectionString("DefaultConnection");
        if (string.IsNullOrWhiteSpace(connectionString))
        {
            throw new InvalidOperationException(
                "Connection string 'DefaultConnection' is not configured for design-time commands.");
        }

        return connectionString;
    }
}
