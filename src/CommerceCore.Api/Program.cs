using System.Globalization;
using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Threading.RateLimiting;
using CommerceCore.Api.Data;
using CommerceCore.Api.Health;
using CommerceCore.Api.Middleware;
using CommerceCore.Api.Models;
using CommerceCore.Api.Security;
using CommerceCore.Api.Services;
using Amazon.S3;
using Amazon.Runtime;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Diagnostics.HealthChecks;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Diagnostics.HealthChecks;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;

var builder = WebApplication.CreateBuilder(args);

// Do not advertise the server software in responses.
builder.WebHost.ConfigureKestrel(options => options.AddServerHeader = false);

// Listening port.
// Render (and similar PaaS hosts) injects the port through the PORT variable.
// Local Docker Compose sets ASPNETCORE_URLS explicitly and does not set PORT,
// so its behaviour is unchanged. When neither is set, keep 5195 so a plain
// `docker run` of the image still listens where its Dockerfile documents.
var platformPort = builder.Configuration["PORT"];
var hasConfiguredUrls =
    !string.IsNullOrWhiteSpace(builder.Configuration["ASPNETCORE_URLS"]) ||
    !string.IsNullOrWhiteSpace(builder.Configuration["urls"]);

if (!string.IsNullOrWhiteSpace(platformPort))
{
    if (!int.TryParse(
            platformPort,
            NumberStyles.None,
            CultureInfo.InvariantCulture,
            out var parsedPort) ||
        parsedPort is < 1 or > 65535)
    {
        throw new InvalidOperationException(
            "PORT must be an integer TCP port between 1 and 65535.");
    }

    // The hosting platform terminates TLS and forwards HTTP to the container.
    builder.WebHost.UseUrls($"http://+:{parsedPort}");
}
else if (!hasConfiguredUrls)
{
    builder.WebHost.UseUrls("http://+:5195");
}

// Read the connection string from configuration.
// Locally it comes from .NET User Secrets; in deployment it comes from an
// environment variable such as ConnectionStrings__DefaultConnection.
var connectionString = builder.Configuration.GetConnectionString("DefaultConnection")
    ?? throw new InvalidOperationException(
        "Connection string 'DefaultConnection' is not configured. " +
        "Set it with: dotnet user-secrets set \"ConnectionStrings:DefaultConnection\" \"<your connection string>\"");

// Select the database provider explicitly. Database:Provider defaults to
// SqlServer so existing SQL Server deployments need no configuration change.
// Set Database:Provider=PostgreSql to use the Npgsql provider.
var databaseProvider = DatabaseProviderConfiguration.Resolve(builder.Configuration);

// Reverse proxy trust for forwarded headers.
// Locally the API is reached through Caddy, which owns a fixed address on the
// private Docker network (ForwardedHeaders__KnownProxies__0). A deployment
// whose proxy egress uses a fixed range can configure CIDR blocks through
// ForwardedHeaders__KnownNetworks__0 instead. Only explicitly listed addresses
// or networks are trusted, so a client connecting directly to the API cannot
// spoof its address or scheme with X-Forwarded-* headers. If nothing is
// configured the middleware is not registered at all and all forwarded
// headers are ignored.
var trustedProxies = new List<IPAddress>();
foreach (var value in builder.Configuration
             .GetSection("ForwardedHeaders:KnownProxies")
             .Get<string[]>() ?? [])
{
    if (!IPAddress.TryParse(value, out var proxy))
    {
        // Fail fast instead of silently running with the wrong trust set.
        throw new InvalidOperationException(
            $"ForwardedHeaders:KnownProxies contains an invalid IP address: '{value}'.");
    }

    trustedProxies.Add(proxy);
}

var trustedNetworks = new List<System.Net.IPNetwork>();
foreach (var value in builder.Configuration
             .GetSection("ForwardedHeaders:KnownNetworks")
             .Get<string[]>() ?? [])
{
    if (!value.Contains('/') ||
        !System.Net.IPNetwork.TryParse(value.AsSpan(), out var network))
    {
        throw new InvalidOperationException(
            $"ForwardedHeaders:KnownNetworks contains an invalid CIDR network: '{value}'.");
    }

    trustedNetworks.Add(network);
}

var hasTrustedProxies = trustedProxies.Count > 0 || trustedNetworks.Count > 0;
if (hasTrustedProxies)
{
    builder.Services.Configure<ForwardedHeadersOptions>(options =>
    {
        // Accept only the two headers the reverse proxy sets for this API.
        options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;

        // One hop: requests arrive directly from the configured proxy, never
        // through an untrusted chain.
        options.ForwardLimit = 1;

        // Remove the framework defaults (loopback) and trust only the
        // explicitly configured proxy addresses and networks.
        options.KnownIPNetworks.Clear();
        options.KnownProxies.Clear();

        foreach (var proxy in trustedProxies)
        {
            options.KnownProxies.Add(proxy);
        }

        foreach (var network in trustedNetworks)
        {
            options.KnownIPNetworks.Add(network);
        }
    });
}

// Optional edge client-IP header (for example CF-Connecting-IP on Render).
// Empty by default: no request header is trusted unless an operator opts in.
// The header name is validated early so a bad value fails startup.
var trustedClientIpHeader = builder.Configuration
    .GetSection(ClientIpOptions.SectionName)[nameof(ClientIpOptions.TrustedHeader)]?.Trim();
if (!string.IsNullOrEmpty(trustedClientIpHeader) &&
    !ClientIpOptions.IsValidHeaderName(trustedClientIpHeader))
{
    throw new InvalidOperationException(
        $"ClientIp:TrustedHeader '{trustedClientIpHeader}' is not a valid HTTP header name.");
}

// Register the MVC controllers that handle HTTP requests.
builder.Services.AddControllers();

// Lets CurrentUserService read the logged-in user from the current request.
builder.Services.AddHttpContextAccessor();

// Data Protection keys are persisted when a path is configured, so protected
// payloads survive container recreation and image rebuilds. The Docker stack
// points this at /app/keys on a named volume; local runs and tests leave the
// setting empty and keep the framework default.
var dataProtectionKeysPath = builder.Configuration["DataProtection:KeysPath"];
var dataProtection = builder.Services
    .AddDataProtection()
    .SetApplicationName("CommerceCore");
if (!string.IsNullOrWhiteSpace(dataProtectionKeysPath))
{
    var resolvedKeysPath = Path.GetFullPath(
        dataProtectionKeysPath,
        builder.Environment.ContentRootPath);
    Directory.CreateDirectory(resolvedKeysPath);
    dataProtection.PersistKeysToFileSystem(new DirectoryInfo(resolvedKeysPath));
}

// Application services (business logic). Scoped: one instance per request,
// sharing that request's DbContext.
builder.Services.AddScoped<ICategoryService, CategoryService>();
builder.Services.AddScoped<IProductService, ProductService>();
builder.Services.AddScoped<IProductImageService, ProductImageService>();
builder.Services.AddScoped<LocalProductImageStorage>();
builder.Services.AddScoped<IProductImageStorage>(services =>
{
    var options = services.GetRequiredService<IOptions<ProductImageStorageOptions>>().Value;
    if (options.StorageMode.Equals("R2", StringComparison.OrdinalIgnoreCase))
    {
        return services.GetRequiredService<R2ProductImageStorage>();
    }

    if (options.StorageMode.Equals("B2", StringComparison.OrdinalIgnoreCase))
    {
        return services.GetRequiredService<B2ProductImageStorage>();
    }

    return services.GetRequiredService<LocalProductImageStorage>();
});
builder.Services.AddScoped<ICustomerService, CustomerService>();
builder.Services.AddScoped<ICartService, CartService>();
builder.Services.AddScoped<IOrderService, OrderService>();
builder.Services.AddScoped<IAuthService, AuthService>();
builder.Services.AddScoped<ICurrentUserService, CurrentUserService>();
builder.Services.AddScoped<IJwtTokenService, JwtTokenService>();
builder.Services.AddScoped<IRefreshTokenService, RefreshTokenService>();
builder.Services.AddScoped<IDashboardService, DashboardService>();

// ASP.NET Core's built-in password hasher (PBKDF2 with a per-password salt).
// It is stateless, so one shared instance is enough.
builder.Services.AddSingleton<IPasswordHasher<Customer>, PasswordHasher<Customer>>();

// Strongly typed settings, bound from configuration (User Secrets / env vars).
builder.Services.Configure<JwtOptions>(builder.Configuration.GetSection(JwtOptions.SectionName));
builder.Services.Configure<AuthRateLimitOptions>(
    builder.Configuration.GetSection(AuthRateLimitOptions.SectionName));
builder.Services.Configure<GeneralRateLimitOptions>(
    builder.Configuration.GetSection(GeneralRateLimitOptions.SectionName));
builder.Services.Configure<RefreshTokenOptions>(builder.Configuration.GetSection(RefreshTokenOptions.SectionName));
builder.Services.Configure<AdminBootstrapOptions>(builder.Configuration.GetSection(AdminBootstrapOptions.SectionName));
builder.Services.Configure<ProductImageOptions>(builder.Configuration.GetSection(ProductImageOptions.SectionName));
builder.Services.Configure<ProductImageStorageOptions>(builder.Configuration.GetSection(ProductImageStorageOptions.SectionName));

var imageStorageOptions = builder.Configuration.GetSection(ProductImageStorageOptions.SectionName).Get<ProductImageStorageOptions>() ?? new();
if (imageStorageOptions.StorageMode.Equals("R2", StringComparison.OrdinalIgnoreCase))
{
    if (string.IsNullOrWhiteSpace(imageStorageOptions.R2Endpoint) ||
        string.IsNullOrWhiteSpace(imageStorageOptions.R2BucketName) ||
        string.IsNullOrWhiteSpace(imageStorageOptions.R2AccessKeyId) ||
        string.IsNullOrWhiteSpace(imageStorageOptions.R2SecretAccessKey) ||
        string.IsNullOrWhiteSpace(imageStorageOptions.PublicBaseUrl))
    {
        throw new InvalidOperationException("R2 image storage requires endpoint, bucket, credentials and public base URL.");
    }

    builder.Services.AddSingleton<IAmazonS3>(_ => new AmazonS3Client(
        new BasicAWSCredentials(imageStorageOptions.R2AccessKeyId, imageStorageOptions.R2SecretAccessKey),
        new AmazonS3Config
        {
            ServiceURL = imageStorageOptions.R2Endpoint,
            AuthenticationRegion = imageStorageOptions.R2Region,
            ForcePathStyle = true,
            RetryMode = RequestRetryMode.Standard,
            MaxErrorRetry = 2
        }));
    builder.Services.AddScoped<R2ProductImageStorage>();
    builder.Services.AddSingleton<IR2ObjectClient, AmazonR2ObjectClient>();
}
else if (imageStorageOptions.StorageMode.Equals("B2", StringComparison.OrdinalIgnoreCase))
{
    if (string.IsNullOrWhiteSpace(imageStorageOptions.B2Endpoint) ||
        string.IsNullOrWhiteSpace(imageStorageOptions.B2BucketName) ||
        string.IsNullOrWhiteSpace(imageStorageOptions.B2AccessKeyId) ||
        string.IsNullOrWhiteSpace(imageStorageOptions.B2SecretAccessKey) ||
        imageStorageOptions.B2UrlExpiryMinutes is < 1 or > 60)
    {
        throw new InvalidOperationException("B2 image storage requires endpoint, bucket, credentials and an expiry between 1 and 60 minutes.");
    }

    builder.Services.AddSingleton<IAmazonS3>(_ => new AmazonS3Client(
        new BasicAWSCredentials(imageStorageOptions.B2AccessKeyId, imageStorageOptions.B2SecretAccessKey),
        new AmazonS3Config
        {
            ServiceURL = imageStorageOptions.B2Endpoint,
            AuthenticationRegion = imageStorageOptions.B2Region,
            ForcePathStyle = true,
            RetryMode = RequestRetryMode.Standard,
            MaxErrorRetry = 2
        }));
    builder.Services.AddSingleton<IB2ObjectClient, AmazonB2ObjectClient>();
    builder.Services.AddScoped<B2ProductImageStorage>();
}
builder.Services.Configure<ClientIpOptions>(builder.Configuration.GetSection(ClientIpOptions.SectionName));

// Register EF Core with the selected provider. No connection is opened here;
// EF Core opens one only when a query or SaveChanges needs it.
//
// Transient-failure retries: brief database unavailability (restart, network
// blip, failover) is retried up to 3 times with a 5 second cap on the delay.
// Only transient errors are retried; business errors are not.
// CommandTimeout(30) keeps the ADO.NET default explicit in configuration.
builder.Services.AddCommerceCoreDatabase(databaseProvider, connectionString);

// JWT bearer authentication: every request with a token is validated against
// the configured issuer, audience, signing key, and lifetime.
builder.Services
    .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer();

// Configure the bearer handler lazily so tests can override JwtOptions through
// dependency injection before the first request.
builder.Services
    .AddOptions<JwtBearerOptions>(JwtBearerDefaults.AuthenticationScheme)
    .Configure<IOptions<JwtOptions>>((bearerOptions, jwtOptionsAccessor) =>
    {
        var jwt = jwtOptionsAccessor.Value;

        // Keep claim names exactly as written ("sub", "role", ...) instead of
        // letting the handler rewrite them to long Microsoft URIs.
        bearerOptions.MapInboundClaims = false;

        // Build the same signing key (including the stable "kid" header) that
        // JwtTokenService uses when it issues tokens.
        bearerOptions.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidIssuer = jwt.Issuer,
            ValidateAudience = true,
            ValidAudience = jwt.Audience,
            ValidateIssuerSigningKey = true,
            IssuerSigningKey = JwtSigningKey.Create(jwt.Key),
            ValidateLifetime = true,
            ClockSkew = TimeSpan.FromSeconds(30),
            NameClaimType = JwtRegisteredClaimNames.Email,
            RoleClaimType = "role"
        };
    });

// Authorization policies used by [Authorize(Policy = ...)].
builder.Services.AddAuthorization(options =>
{
    options.AddPolicy(AuthorizationPolicies.AdminOnly, policy =>
        policy.RequireRole(Roles.Admin));

    options.AddPolicy(AuthorizationPolicies.CustomerOrAdmin, policy =>
        policy.RequireRole(Roles.Customer, Roles.Admin));

    // Customer-only: for endpoints where only customers (not admins) should act.
    // Admins must use the administrative endpoints instead.
    options.AddPolicy(AuthorizationPolicies.CustomerOnly, policy =>
        policy.RequireRole(Roles.Customer));

    // Staff or Admin: for store operations (catalogue, orders, reporting).
    // Customers cannot access these endpoints.
    options.AddPolicy(AuthorizationPolicies.StaffOrAdmin, policy =>
        policy.RequireRole(Roles.Staff, Roles.Admin));
});

// Rate limiting. The auth endpoints have a strict named policy; a broader
// global limiter protects every other endpoint. Both are per client IP.
// Counters live in each API process: this is correct for the single-instance
// Compose deployment, but a scaled-out deployment needs a shared store (for
// example Redis) so limits apply across all instances.
builder.Services.AddSingleton<AuthRateLimiterPolicy>();
builder.Services.AddRateLimiter(options =>
{
    options.AddPolicy<string, AuthRateLimiterPolicy>(AuthRateLimiterPolicy.PolicyName);
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;

    options.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, string>(httpContext =>
    {
        var path = httpContext.Request.Path;

        // Health probes and Swagger are infrastructure/dev tooling, not user
        // traffic, so they must never be blocked by the general API limit.
        // Product images are static assets, not API calls: a catalogue page can
        // request many at once, so they are excluded too (and cached for a year).
        if (path.StartsWithSegments("/health") ||
            path.StartsWithSegments("/swagger") ||
            path.StartsWithSegments(ProductImageOptions.PublicRequestPath))
        {
            return RateLimitPartition.GetNoLimiter("excluded");
        }

        // Resolve the options per request because the test host replaces them
        // through dependency injection after the app is built.
        var generalOptions = httpContext.RequestServices
            .GetRequiredService<IOptions<GeneralRateLimitOptions>>()
            .Value;

        // Forwarded headers from a trusted proxy (or the explicitly configured
        // edge client-IP header) make this the real client address rather than
        // the proxy container address.
        var partitionKey = httpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown";

        return RateLimitPartition.GetFixedWindowLimiter(partitionKey, _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = generalOptions.GeneralPermitLimit,
            Window = TimeSpan.FromSeconds(generalOptions.GeneralWindowSeconds),
            QueueLimit = 0,
            AutoReplenishment = true
        });
    });

    options.OnRejected = (context, _) =>
    {
        // Tell well-behaved clients how long to wait. Fixed-window limiters
        // report this through lease metadata.
        if (context.Lease.TryGetMetadata(MetadataName.RetryAfter, out var retryAfter))
        {
            context.HttpContext.Response.Headers.RetryAfter =
                ((int)Math.Ceiling(retryAfter.TotalSeconds)).ToString(CultureInfo.InvariantCulture);
        }

        return ValueTask.CompletedTask;
    };
});

// Health checks. "live" only proves the process responds; "ready" also checks
// that the configured database is reachable. No sensitive details are returned publicly.
builder.Services.AddHealthChecks()
    .AddCheck("self", () => HealthCheckResult.Healthy(), tags: ["live"])
    .AddCheck<DatabaseHealthCheck>("database", tags: ["ready"]);

// Swagger/OpenAPI: describes the API and serves the interactive UI.
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(options =>
{
    options.SwaggerDoc("v1", new()
    {
        Title = "CommerceCore API",
        Version = "v1",
        Description = "Enterprise E-Commerce & Order Management System API."
    });
});

var app = builder.Build();

// Fail fast if the JWT signing key is missing or too weak. A silent weak key
// would make every token forgeable, so refusing to start is the safe choice.
var jwtOptions = app.Services.GetRequiredService<IOptions<JwtOptions>>().Value;
if (string.IsNullOrWhiteSpace(jwtOptions.Key) ||
    Encoding.UTF8.GetByteCount(jwtOptions.Key) < 32)
{
    throw new InvalidOperationException(
        "JWT signing key is missing or too short (HS256 needs at least 32 bytes). " +
        "Set it with: dotnet user-secrets set \"Jwt:Key\" \"<a long random value>\"");
}

// One-time admin bootstrap (no-op if disabled or admin already exists)
using (var scope = app.Services.CreateScope())
{
    var logger = scope.ServiceProvider.GetRequiredService<ILogger<Program>>();
    await AdminBootstrapper.RunAsync(app.Services, logger);
}

// Forwarded headers must run before HSTS, HTTPS redirection and the rate
// limiter, because each depends on the scheme or the client address. When no
// trusted proxy is configured the middleware is deliberately absent, so the
// application ignores X-Forwarded-* headers entirely (secure default).
if (hasTrustedProxies)
{
    app.UseForwardedHeaders();
}

// Optional platform edge header (for example CF-Connecting-IP on Render).
// Runs after forwarded headers and before logging, rate limiting and auth,
// which all read HttpContext.Connection.RemoteIpAddress. Disabled unless
// ClientIp:TrustedHeader is configured.
app.UseMiddleware<ClientIpResolutionMiddleware>();

// HSTS is only meaningful over HTTPS and must not affect local development.
if (!app.Environment.IsDevelopment())
{
    app.UseHsts();
}

// Order matters:
//   1. Correlation ID first, so every later log line and every response
//      (including errors and redirects) carries the same ID.
//   2. Security headers next, before anything can write a response body.
//   3. Request logging wraps exception handling so it records the final
//      status code of every request, including converted 500s.
//   4. Exception handling turns any unhandled exception into a safe,
//      consistent ProblemDetails response without leaking internals.
app.UseMiddleware<CorrelationIdMiddleware>();
app.UseMiddleware<SecurityHeadersMiddleware>();
app.UseMiddleware<RequestLoggingMiddleware>();
app.UseMiddleware<ExceptionHandlingMiddleware>();

// The interactive documentation is only exposed during development.
if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

app.UseHttpsRedirection();

// Product images live outside the published binaries. The configured root is
// created at startup and served read-only at /uploads. File names are
// generated GUIDs, so a replaced image always gets a new URL and a year-long
// immutable cache cannot serve stale content.
var productImageOptions = app.Services
    .GetRequiredService<IOptions<ProductImageOptions>>()
    .Value;
var productImagesRoot = ProductImagePaths.ResolveRoot(
    app.Environment.ContentRootPath,
    productImageOptions);
Directory.CreateDirectory(productImagesRoot);

app.UseStaticFiles(new StaticFileOptions
{
    FileProvider = new PhysicalFileProvider(productImagesRoot),
    RequestPath = ProductImageOptions.PublicRequestPath,
    OnPrepareResponse = context =>
    {
        context.Context.Response.Headers.CacheControl =
            "public, max-age=31536000, immutable";
    }
});

// Routing must run before the rate limiter so it can see endpoint metadata
// such as [EnableRateLimiting].
app.UseRouting();

app.UseRateLimiter();

app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();

// Health endpoints are anonymous and routed outside the rate limiter's
// general partition (see the path check above).
app.MapHealthChecks("/health/live", new HealthCheckOptions
{
    Predicate = registration => registration.Tags.Contains("live"),
    ResponseWriter = HealthResponseWriter.WriteAsync
});

app.MapHealthChecks("/health/ready", new HealthCheckOptions
{
    Predicate = registration => registration.Tags.Contains("ready"),
    ResponseWriter = HealthResponseWriter.WriteAsync
});

app.Run();

// Exposed so integration tests can boot the API with WebApplicationFactory.
public partial class Program { }
