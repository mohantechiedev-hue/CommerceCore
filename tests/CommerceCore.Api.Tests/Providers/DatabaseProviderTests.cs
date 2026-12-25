using CommerceCore.Api.Data;
using CommerceCore.Api.Models;
using CommerceCore.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;

namespace CommerceCore.Api.Tests.Providers;

/// <summary>
/// Provider selection, model compatibility and provider-aware SQL checks that
/// do not need a live database. These run in both the SQL Server and the
/// PostgreSQL test jobs and protect the SQL Server default from regressions.
/// </summary>
public class DatabaseProviderTests
{
    private const string SqlServerPlaceholderConnection =
        "Server=127.0.0.1,1;Database=DesignTimeModel;User Id=placeholder;Password=not-used;Encrypt=False;TrustServerCertificate=True;";

    private const string PostgreSqlPlaceholderConnection =
        "Host=127.0.0.1;Port=1;Database=DesignTimeModel;Username=placeholder;Password=not-used";

    private static IConfiguration Config(params (string Key, string? Value)[] values)
    {
        return new ConfigurationBuilder()
            .AddInMemoryCollection(values.Select(value =>
                new KeyValuePair<string, string?>(value.Key, value.Value)))
            .Build();
    }

    private static AppDbContext CreateSqlServerContext()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>();
        DatabaseProviderConfiguration.Configure(
            options,
            DatabaseProvider.SqlServer,
            SqlServerPlaceholderConnection);
        return new AppDbContext(options.Options);
    }

    private static PostgreSqlAppDbContext CreatePostgreSqlContext()
    {
        var options = new DbContextOptionsBuilder<PostgreSqlAppDbContext>();
        DatabaseProviderConfiguration.Configure(
            options,
            DatabaseProvider.PostgreSql,
            PostgreSqlPlaceholderConnection);
        return new PostgreSqlAppDbContext(options.Options);
    }

    // ========== Provider selection ==========

    [Fact]
    public void Resolve_WhenProviderMissing_DefaultsToSqlServer()
    {
        var provider = DatabaseProviderConfiguration.Resolve(Config());

        Assert.Equal(DatabaseProvider.SqlServer, provider);
    }

    [Fact]
    public void Resolve_WhenProviderBlank_DefaultsToSqlServer()
    {
        var provider = DatabaseProviderConfiguration.Resolve(
            Config((DatabaseProviderConfiguration.ConfigurationKey, "   ")));

        Assert.Equal(DatabaseProvider.SqlServer, provider);
    }

    [Theory]
    [InlineData("SqlServer", DatabaseProvider.SqlServer)]
    [InlineData("sqlserver", DatabaseProvider.SqlServer)]
    [InlineData("PostgreSql", DatabaseProvider.PostgreSql)]
    [InlineData(" postgresql ", DatabaseProvider.PostgreSql)]
    public void Resolve_ConfiguredProvider_IsCaseInsensitive(
        string configuredValue,
        DatabaseProvider expected)
    {
        var provider = DatabaseProviderConfiguration.Resolve(
            Config((DatabaseProviderConfiguration.ConfigurationKey, configuredValue)));

        Assert.Equal(expected, provider);
    }

    [Fact]
    public void Resolve_WhenProviderRequiredButMissing_Throws()
    {
        var exception = Assert.Throws<InvalidOperationException>(() =>
            DatabaseProviderConfiguration.Resolve(Config(), defaultWhenMissing: false));

        Assert.Contains(DatabaseProviderConfiguration.ConfigurationKey, exception.Message);
    }

    [Fact]
    public void Resolve_UnknownProvider_ThrowsWithoutEchoingConfiguredValue()
    {
        const string value = "Host=secret-host;Password=NeverPrintThisValue";

        var exception = Assert.Throws<InvalidOperationException>(() =>
            DatabaseProviderConfiguration.Resolve(
                Config((DatabaseProviderConfiguration.ConfigurationKey, value))));

        Assert.Contains("Unsupported database provider", exception.Message);
        Assert.DoesNotContain("NeverPrintThisValue", exception.Message);
    }

    // ========== Design-time provider safety ==========

    [Fact]
    public void DesignTime_PostgreSqlRequiresExplicitProvider()
    {
        var exception = Assert.Throws<InvalidOperationException>(() =>
            DesignTimeConfiguration.ResolveProvider(Config(), DatabaseProvider.PostgreSql));

        Assert.Contains(DatabaseProviderConfiguration.PostgreSqlName, exception.Message);
    }

    [Fact]
    public void DesignTime_SqlServerFactoryRefusesPostgreSqlConfiguration()
    {
        var configuration = Config(
            (DatabaseProviderConfiguration.ConfigurationKey, DatabaseProviderConfiguration.PostgreSqlName));

        var exception = Assert.Throws<InvalidOperationException>(() =>
            DesignTimeConfiguration.ResolveProvider(configuration, DatabaseProvider.SqlServer));

        Assert.Contains("Refusing", exception.Message);
    }

    [Fact]
    public void DesignTime_PostgreSqlFactoryRefusesSqlServerConfiguration()
    {
        var configuration = Config(
            (DatabaseProviderConfiguration.ConfigurationKey, DatabaseProviderConfiguration.SqlServerName));

        var exception = Assert.Throws<InvalidOperationException>(() =>
            DesignTimeConfiguration.ResolveProvider(configuration, DatabaseProvider.PostgreSql));

        Assert.Contains("Refusing", exception.Message);
    }

    [Fact]
    public void DesignTime_DefaultProviderRemainsSqlServer()
    {
        var provider = DesignTimeConfiguration.ResolveProvider(Config(), DatabaseProvider.SqlServer);

        Assert.Equal(DatabaseProvider.SqlServer, provider);
    }

    [Fact]
    public void DesignTime_PostgreSqlAcceptsExplicitPostgreSqlProvider()
    {
        var configuration = Config(
            (DatabaseProviderConfiguration.ConfigurationKey, DatabaseProviderConfiguration.PostgreSqlName));

        var provider = DesignTimeConfiguration.ResolveProvider(configuration, DatabaseProvider.PostgreSql);

        Assert.Equal(DatabaseProvider.PostgreSql, provider);
    }

    // ========== EF Core model per provider ==========

    [Fact]
    public void SqlServerModel_PreservesFilteredIndexesRowVersionAndDefaults()
    {
        using var db = CreateSqlServerContext();
        var model = db.Model;

        var productType = model.FindEntityType(typeof(Product))!;
        var productSku = productType.GetIndexes()
            .Single(index => index.GetDatabaseName() == "IX_Products_Sku");
        Assert.True(productSku.IsUnique);
        Assert.Equal("[IsActive] = 1", productSku.GetFilter());

        var customerEmail = model.FindEntityType(typeof(Customer))!
            .GetIndexes()
            .Single(index => index.GetDatabaseName() == "IX_Customers_Email_Active");
        Assert.True(customerEmail.IsUnique);
        Assert.Equal("[IsActive] = 1", customerEmail.GetFilter());

        var categoryIndex = model.FindEntityType(typeof(Category))!
            .GetIndexes()
            .Single(index => index.GetDatabaseName() == "IX_Categories_Name");
        Assert.True(categoryIndex.IsUnique);
        Assert.Equal("[IsActive] = 1", categoryIndex.GetFilter());

        Assert.Equal(
            "SYSUTCDATETIME()",
            productType.FindProperty(nameof(Product.CreatedAtUtc))!.GetDefaultValueSql());

        var orderType = model.FindEntityType(typeof(Order))!;
        var rowVersion = orderType.FindProperty(nameof(Order.RowVersion))!;
        Assert.True(rowVersion.IsConcurrencyToken);
        Assert.Equal("rowversion", rowVersion.GetColumnType());
        Assert.Null(orderType.FindProperty("xmin"));
    }

    [Fact]
    public void PostgreSqlModel_UsesProviderSpecificFiltersDefaultsAndXminTokens()
    {
        using var db = CreatePostgreSqlContext();
        var model = db.Model;

        var productType = model.FindEntityType(typeof(Product))!;
        var productSku = productType.GetIndexes()
            .Single(index => index.GetDatabaseName() == "IX_Products_Sku");
        Assert.True(productSku.IsUnique);
        Assert.Equal("\"IsActive\" = TRUE", productSku.GetFilter());

        var customerEmail = model.FindEntityType(typeof(Customer))!
            .GetIndexes()
            .Single(index => index.GetDatabaseName() == "IX_Customers_Email_Active");
        Assert.Equal("\"IsActive\" = TRUE", customerEmail.GetFilter());

        var defaultAddress = model.FindEntityType(typeof(Address))!
            .GetIndexes()
            .Single(index => index.GetDatabaseName() == "IX_Addresses_CustomerId_IsDefault_Active");
        Assert.Equal("\"IsDefault\" = TRUE", defaultAddress.GetFilter());

        Assert.Equal(
            "now()",
            productType.FindProperty(nameof(Product.CreatedAtUtc))!.GetDefaultValueSql());

        // The SQL Server-only category index is replaced by the functional
        // partial unique index created in the PostgreSQL migration.
        var categoryType = model.FindEntityType(typeof(Category))!;
        Assert.DoesNotContain(
            categoryType.GetIndexes(),
            index => index.GetDatabaseName() == "IX_Categories_Name");

        foreach (var entityType in new[]
                 {
                     model.FindEntityType(typeof(Order))!,
                     model.FindEntityType(typeof(CartItem))!
                 })
        {
            Assert.Null(entityType.FindProperty(nameof(Order.RowVersion)));
            var xmin = entityType.FindProperty("xmin");
            Assert.NotNull(xmin);
            Assert.True(xmin!.IsConcurrencyToken);
            Assert.Equal("xid", xmin.GetColumnType());
            Assert.Equal(ValueGenerated.OnAddOrUpdate, xmin.ValueGenerated);
        }
    }

    // ========== Provider-aware query translation ==========

    [Fact]
    public void PostgreSqlCategoryQuery_TranslatesCaseInsensitiveComparisonAndOrdering()
    {
        using var db = CreatePostgreSqlContext();
        const string normalizedName = "books";

        var sql = db.Categories
            .Where(category => category.IsActive && category.Name.ToLower() == normalizedName)
            .OrderBy(category => category.Name.ToLower())
            .ThenBy(category => category.Name)
            .ToQueryString();

        Assert.Contains("lower(", sql);
        Assert.Contains("\"Name\"", sql);
        Assert.Contains("ORDER BY", sql);
        Assert.DoesNotContain("[", sql);
    }

    [Fact]
    public void PostgreSqlOrderSearchQuery_TranslatesOrderNumberContains()
    {
        using var db = CreatePostgreSqlContext();
        const int exactOrderId = 42;
        const string term = "4";

        var sql = db.Orders
            .Where(order => order.Id == exactOrderId || order.Id.ToString().Contains(term))
            .ToQueryString();

        var normalizedSql = sql.ToLowerInvariant();
        Assert.Contains("\"Id\"", sql);
        Assert.DoesNotContain("[", sql);
        Assert.True(
            normalizedSql.Contains("cast") ||
            normalizedSql.Contains("strpos") ||
            normalizedSql.Contains("like") ||
            normalizedSql.Contains("text"));
    }

    // ========== Startup registration ==========

    [Fact]
    public void Startup_SqlServerProvider_RegistersSqlServerContext()
    {
        using var factory = TestHost.CreateWithDatabaseConnectionString(
            SqlServerPlaceholderConnection,
            provider: DatabaseProvider.SqlServer);
        using var scope = factory.Services.CreateScope();

        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        Assert.IsType<AppDbContext>(db);
        Assert.True(db.Database.IsSqlServer());
    }

    [Fact]
    public void Startup_PostgreSqlProvider_RegistersPostgreSqlContext()
    {
        using var factory = TestHost.CreateWithDatabaseConnectionString(
            PostgreSqlPlaceholderConnection,
            provider: DatabaseProvider.PostgreSql);
        using var scope = factory.Services.CreateScope();

        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        Assert.IsType<PostgreSqlAppDbContext>(db);
        Assert.True(db.Database.IsNpgsql());
    }

    [Fact]
    public void Startup_UnsupportedProvider_FailsWithoutEchoingValue()
    {
        const string invalidValue = "Unsupported_Provider_Secret_Value";
        using var factory = TestHost.CreateWithDatabaseConnectionString(
            SqlServerPlaceholderConnection,
            provider: DatabaseProvider.SqlServer,
            startupSettings: new Dictionary<string, string?>
            {
                [DatabaseProviderConfiguration.ConfigurationKey] = invalidValue
            });

        var exception = Assert.Throws<InvalidOperationException>(() => factory.CreateClient());

        Assert.Contains("Unsupported database provider", exception.Message);
        Assert.DoesNotContain(invalidValue, exception.Message);
    }

    // ========== Unique-constraint error classification ==========

    [Fact]
    public void UniqueConstraintErrorHelper_PostgreSql_MatchesExpectedConstraintOnly()
    {
        var postgresException = new PostgresException(
            messageText: "duplicate key value violates unique constraint \"IX_Products_Sku\"",
            severity: "ERROR",
            invariantSeverity: "ERROR",
            sqlState: PostgresErrorCodes.UniqueViolation,
            constraintName: "IX_Products_Sku");
        var exception = new DbUpdateException("save failed", postgresException);

        Assert.True(UniqueConstraintErrorHelper.IsUniqueConstraintViolation(
            exception,
            "IX_Products_Sku"));
        Assert.True(UniqueConstraintErrorHelper.IsUniqueConstraintViolation(
            exception,
            "IX_Categories_Name",
            "IX_Products_Sku"));
        Assert.False(UniqueConstraintErrorHelper.IsUniqueConstraintViolation(
            exception,
            "IX_Customers_Email_Active"));
        Assert.False(UniqueConstraintErrorHelper.IsUniqueConstraintViolation(
            exception,
            "IX_Categories_Name",
            "IX_Categories_Name_Active"));
    }

    [Fact]
    public void UniqueConstraintErrorHelper_RejectsUnrelatedDatabaseAndNonDatabaseErrors()
    {
        var checkViolation = new PostgresException(
            messageText: "check constraint violated",
            severity: "ERROR",
            invariantSeverity: "ERROR",
            sqlState: PostgresErrorCodes.CheckViolation,
            constraintName: "IX_Products_Sku");
        var checkException = new DbUpdateException("save failed", checkViolation);
        var otherException = new DbUpdateException(
            "save failed",
            new InvalidOperationException("not a provider exception"));

        Assert.False(UniqueConstraintErrorHelper.IsUniqueConstraintViolation(
            checkException,
            "IX_Products_Sku"));
        Assert.False(UniqueConstraintErrorHelper.IsUniqueConstraintViolation(
            otherException,
            "IX_Products_Sku"));
    }
}
