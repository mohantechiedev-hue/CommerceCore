using CommerceCore.Api.Data;
using CommerceCore.Api.Security;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;

namespace CommerceCore.Api.Tests.Infrastructure;

/// <summary>
/// Boots the real API against a unique LocalDB database.
/// <para>
/// A separate database per factory instance keeps test runs isolated. The
/// real EF Core migrations are applied, so the schema and the filtered unique
/// index are exactly what production will use. The database is deleted when
/// the factory is disposed.
/// </para>
/// </summary>
public class ApiFactory : WebApplicationFactory<Program>
{
    /// <summary>
    /// A throwaway signing key used only by tests. It is long enough for HS256
    /// and is never used outside the test process.
    /// </summary>
    public const string TestJwtKey = "commerce-core-integration-test-signing-key-0123456789";

    private readonly string _databaseName = $"CommerceCoreTests_{Guid.NewGuid():N}";
    private readonly int _authPermitLimit;

    public ApiFactory()
        : this(authPermitLimit: 1000)
    {
    }

    /// <summary>
    /// Creates a factory with a custom auth rate limit. Used by the rate-limit
    /// test, which needs a very small window to trigger a 429 quickly.
    /// Internal so xUnit still sees a single public constructor for the fixture.
    /// </summary>
    internal ApiFactory(int authPermitLimit)
    {
        _authPermitLimit = authPermitLimit;
    }

    private string ConnectionString =>
        $"Server=(localdb)\\MSSQLLocalDB;Database={_databaseName};Trusted_Connection=True;TrustServerCertificate=True";

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.ConfigureServices(services =>
        {
            // Program.cs registers AppDbContext with the development
            // connection string. Remove those registrations and register the
            // context again, pointed at this factory's throwaway database.
            //
            // This runs after the app's own registrations, which is why the
            // replacement wins. Adding a configuration source instead is not
            // reliable with minimal hosting: the app's own sources are added
            // after the test's, so user secrets can override the test value.
            var registrations = services
                .Where(descriptor =>
                    descriptor.ServiceType == typeof(DbContextOptions<AppDbContext>) ||
                    descriptor.ServiceType == typeof(DbContextOptions) ||
                    descriptor.ServiceType == typeof(AppDbContext) ||
                    (descriptor.ServiceType.IsGenericType &&
                     descriptor.ServiceType.GetGenericTypeDefinition() == typeof(IDbContextOptionsConfiguration<>) &&
                     descriptor.ServiceType.GenericTypeArguments[0] == typeof(AppDbContext)))
                .ToList();

            foreach (var registration in registrations)
            {
                services.Remove(registration);
            }

            services.AddDbContext<AppDbContext>(options => options.UseSqlServer(ConnectionString));

            // Supply test-only JWT settings and a generous auth rate limit.
            // These Configure actions run after the app's own configuration
            // binding, so they win without touching user secrets.
            services.Configure<JwtOptions>(options =>
            {
                options.Key = TestJwtKey;
                options.Issuer = "CommerceCore";
                options.Audience = "CommerceCoreClients";
                options.AccessTokenMinutes = 15;
            });

            services.Configure<AuthRateLimitOptions>(options =>
            {
                options.AuthPermitLimit = _authPermitLimit;
                options.AuthWindowSeconds = 60;
            });
        });
    }

    protected override IHost CreateHost(IHostBuilder builder)
    {
        var host = base.CreateHost(builder);

        using var scope = host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        // Safety net: if the override ever stops working, fail loudly instead
        // of running tests against the development database.
        if (!UsesIsolatedDatabase(db))
        {
            throw new InvalidOperationException(
                "The test factory is not using its isolated database. " +
                "Refusing to run tests against the development database.");
        }

        db.Database.Migrate();

        return host;
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            try
            {
                using var scope = Services.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

                // Only ever drop the throwaway database, never the real one.
                if (UsesIsolatedDatabase(db))
                {
                    db.Database.EnsureDeleted();
                }
            }
            catch
            {
                // Cleanup is best effort; a cleanup failure must not hide a
                // test result. Leftover test databases can be deleted manually.
            }
        }

        base.Dispose(disposing);
    }

    private bool UsesIsolatedDatabase(AppDbContext db)
    {
        var connectionString = db.Database.GetConnectionString();

        return connectionString is not null &&
               connectionString.Contains(_databaseName, StringComparison.Ordinal);
    }
}
