using CommerceCore.Api.Data;
using CommerceCore.Api.Security;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.Extensions.DependencyInjection;

namespace CommerceCore.Api.Tests.Infrastructure;

/// <summary>
/// Builds a lightweight test host for tests that do not need a real database.
/// <para>
/// The API refuses to start without a connection string, so a placeholder is
/// supplied for the selected test provider. The <see cref="AppDbContext"/>
/// registration is replaced with the same placeholder, which means a bug in a
/// test can never accidentally query the developer's real database.
/// </para>
/// </summary>
internal static class TestHost
{
    public static string PlaceholderConnectionString =>
        TestDatabaseSettings.PlaceholderConnectionString;

    /// <summary>
    /// Creates a test host. Settings read by the API during startup (such as the
    /// connection string) must be supplied through <paramref name="startupSettings"/>:
    /// the application builder hook runs before the entry point reads them,
    /// whereas <paramref name="configure"/> callbacks run later.
    /// </summary>
    public static WebApplicationFactory<Program> CreateWithDatabaseConnectionString(
        string connectionString,
        Action<IWebHostBuilder>? configure = null,
        IReadOnlyDictionary<string, string?>? startupSettings = null,
        DatabaseProvider? provider = null)
    {
        return new TestWebApplicationFactory(
            connectionString,
            provider ?? TestDatabaseSettings.Provider,
            configure,
            startupSettings);
    }

    private sealed class TestWebApplicationFactory : WebApplicationFactory<Program>
    {
        private readonly string _connectionString;
        private readonly DatabaseProvider _provider;
        private readonly Action<IWebHostBuilder>? _configure;
        private readonly IReadOnlyDictionary<string, string?> _startupSettings;

        public TestWebApplicationFactory(
            string connectionString,
            DatabaseProvider provider,
            Action<IWebHostBuilder>? configure,
            IReadOnlyDictionary<string, string?>? startupSettings)
        {
            _connectionString = connectionString;
            _provider = provider;
            _configure = configure;
            _startupSettings = startupSettings ?? new Dictionary<string, string?>();
        }

        /// <summary>
        /// Settings are passed with <c>UseSetting</c>, which feeds the deferred
        /// host configuration the entry point sees while it is being created.
        /// This is early enough for the API's startup checks and keeps the test
        /// suite independent of developer user secrets and CI environment.
        /// </summary>
        protected override void ConfigureWebHost(IWebHostBuilder builder)
        {
            builder.UseSetting("ConnectionStrings:DefaultConnection", _connectionString);
            builder.UseSetting(
                DatabaseProviderConfiguration.ConfigurationKey,
                DatabaseProviderConfiguration.ToConfigurationValue(_provider));
            builder.UseSetting("Jwt:Issuer", "CommerceCore");
            builder.UseSetting("Jwt:Audience", "CommerceCoreClients");

            foreach (var (key, value) in _startupSettings)
            {
                if (value is not null)
                {
                    builder.UseSetting(key, value);
                }
            }

            builder.ConfigureServices(services =>
            {
                var registrations = services
                    .Where(descriptor =>
                        descriptor.ServiceType == typeof(DbContextOptions) ||
                        descriptor.ServiceType == typeof(AppDbContext) ||
                        descriptor.ServiceType == typeof(PostgreSqlAppDbContext) ||
                        (descriptor.ServiceType.IsGenericType &&
                         (descriptor.ServiceType.GetGenericTypeDefinition() == typeof(DbContextOptions<>) ||
                          descriptor.ServiceType.GetGenericTypeDefinition() == typeof(IDbContextOptionsConfiguration<>)) &&
                         (descriptor.ServiceType.GenericTypeArguments[0] == typeof(AppDbContext) ||
                          descriptor.ServiceType.GenericTypeArguments[0] == typeof(PostgreSqlAppDbContext))))
                    .ToList();

                foreach (var registration in registrations)
                {
                    services.Remove(registration);
                }

                services.AddCommerceCoreDatabase(_provider, _connectionString);

                // Configure<>() runs after the app's own configuration binding,
                // so the test key always wins over user secrets.
                services.Configure<JwtOptions>(options =>
                {
                    options.Key = ApiFactory.TestJwtKey;
                    options.Issuer = "CommerceCore";
                    options.Audience = "CommerceCoreClients";
                    options.AccessTokenMinutes = 15;
                });

                // Keep the general limiter out of the way for non-limiter tests.
                services.Configure<GeneralRateLimitOptions>(options =>
                {
                    options.GeneralPermitLimit = 1000;
                    options.GeneralWindowSeconds = 60;
                });

                // The placeholder database has no schema. Make sure a developer
                // who set AdminBootstrap in user secrets does not make startup
                // query it.
                services.Configure<AdminBootstrapOptions>(options =>
                {
                    options.Email = string.Empty;
                    options.Password = string.Empty;
                });
            });

            _configure?.Invoke(builder);
        }
    }
}
