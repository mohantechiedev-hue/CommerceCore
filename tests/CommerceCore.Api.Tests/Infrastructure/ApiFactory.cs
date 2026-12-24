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
    private readonly int _generalPermitLimit;

    // Each factory writes images into its own temp folder so tests never touch
    // the development uploads folder and can assert on the stored files.
    private readonly string _productImagesRoot = Path.Combine(
        Path.GetTempPath(),
        "commercecore-tests-images",
        Guid.NewGuid().ToString("N"));

    /// <summary>Folder where this factory stores uploaded product images.</summary>
    public string ProductImagesRoot => _productImagesRoot;

    public ApiFactory()
        : this(authPermitLimit: 1000)
    {
    }

    /// <summary>
    /// Creates a factory with custom rate limits. Used by the rate-limit tests,
    /// which need very small windows to trigger a 429 quickly. The defaults
    /// are deliberately high so ordinary test traffic never hits them.
    /// Internal so xUnit still sees a single public constructor for the fixture.
    /// </summary>
    internal ApiFactory(int authPermitLimit, int generalPermitLimit = 1000)
    {
        _authPermitLimit = authPermitLimit;
        _generalPermitLimit = generalPermitLimit;
    }

    private string ConnectionString
    {
        get
        {
            // Local development defaults to LocalDB (Windows only). CI (or any
            // other development machine) can point the suite at a real SQL
            // Server instance instead. The database name stays unique per
            // factory, so the isolation guard in CreateHost still applies.
            var server = Environment.GetEnvironmentVariable("COMMERCECORE_TEST_SQLSERVER");

            if (!string.IsNullOrWhiteSpace(server))
            {
                var user = Environment.GetEnvironmentVariable("COMMERCECORE_TEST_SQL_USER") ?? "sa";
                var password = Environment.GetEnvironmentVariable("COMMERCECORE_TEST_SQL_PASSWORD") ?? string.Empty;

                var builder = new Microsoft.Data.SqlClient.SqlConnectionStringBuilder
                {
                    DataSource = server,
                    InitialCatalog = _databaseName,
                    UserID = user,
                    Password = password,
                    Encrypt = true,
                    TrustServerCertificate = true,
                    ConnectTimeout = 30
                };

                return builder.ConnectionString;
            }

            return $"Server=(localdb)\\MSSQLLocalDB;Database={_databaseName};Trusted_Connection=True;TrustServerCertificate=True";
        }
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        // UseSetting feeds the deferred host configuration, so the value is
        // available to the API's startup checks (which run before the host is
        // built). ConfigureAppConfiguration would run too late for them. This
        // also keeps the suite independent of user secrets and CI environment.
        builder.UseSetting("ConnectionStrings:DefaultConnection", ConnectionString);
        builder.UseSetting("ProductImages:RootPath", _productImagesRoot);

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

            services.Configure<GeneralRateLimitOptions>(options =>
            {
                options.GeneralPermitLimit = _generalPermitLimit;
                options.GeneralWindowSeconds = 60;
            });

            // Test-friendly refresh token settings: http TestServer + Lax for cross-origin
            services.Configure<RefreshTokenOptions>(options =>
            {
                options.Secure = false;
                options.SameSite = "Lax";
                options.LifetimeDays = 14;
                options.CookieName = "cc_refresh";
                options.CookiePath = "/api/v1/auth";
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

            try
            {
                if (Directory.Exists(_productImagesRoot))
                {
                    Directory.Delete(_productImagesRoot, recursive: true);
                }
            }
            catch
            {
                // Same rule: temp image cleanup never masks a test result.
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
