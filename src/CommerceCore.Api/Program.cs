using System.IdentityModel.Tokens.Jwt;
using System.Text;
using CommerceCore.Api.Data;
using CommerceCore.Api.Models;
using CommerceCore.Api.Security;
using CommerceCore.Api.Services;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;

var builder = WebApplication.CreateBuilder(args);

// Read the connection string from configuration.
// Locally it comes from .NET User Secrets; in deployment it comes from an
// environment variable such as ConnectionStrings__DefaultConnection.
var connectionString = builder.Configuration.GetConnectionString("DefaultConnection")
    ?? throw new InvalidOperationException(
        "Connection string 'DefaultConnection' is not configured. " +
        "Set it with: dotnet user-secrets set \"ConnectionStrings:DefaultConnection\" \"<your connection string>\"");

// Register the MVC controllers that handle HTTP requests.
builder.Services.AddControllers();

// Lets CurrentUserService read the logged-in user from the current request.
builder.Services.AddHttpContextAccessor();

// Application services (business logic). Scoped: one instance per request,
// sharing that request's DbContext.
builder.Services.AddScoped<ICategoryService, CategoryService>();
builder.Services.AddScoped<IProductService, ProductService>();
builder.Services.AddScoped<ICustomerService, CustomerService>();
builder.Services.AddScoped<ICartService, CartService>();
builder.Services.AddScoped<IOrderService, OrderService>();
builder.Services.AddScoped<IAuthService, AuthService>();
builder.Services.AddScoped<ICurrentUserService, CurrentUserService>();
builder.Services.AddScoped<IJwtTokenService, JwtTokenService>();

// ASP.NET Core's built-in password hasher (PBKDF2 with a per-password salt).
// It is stateless, so one shared instance is enough.
builder.Services.AddSingleton<IPasswordHasher<Customer>, PasswordHasher<Customer>>();

// Strongly typed settings, bound from configuration (User Secrets / env vars).
builder.Services.Configure<JwtOptions>(builder.Configuration.GetSection(JwtOptions.SectionName));
builder.Services.Configure<AuthRateLimitOptions>(
    builder.Configuration.GetSection(AuthRateLimitOptions.SectionName));

// Register EF Core with SQL Server. No connection is opened here;
// EF Core opens one only when a query or SaveChanges needs it.
builder.Services.AddDbContext<AppDbContext>(options =>
    options.UseSqlServer(connectionString));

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

        bearerOptions.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidIssuer = jwt.Issuer,
            ValidateAudience = true,
            ValidAudience = jwt.Audience,
            ValidateIssuerSigningKey = true,
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwt.Key)),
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
});

// Basic per-IP rate limiting for the auth endpoints.
builder.Services.AddSingleton<AuthRateLimiterPolicy>();
builder.Services.AddRateLimiter(options =>
{
    options.AddPolicy<string, AuthRateLimiterPolicy>(AuthRateLimiterPolicy.PolicyName);
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
});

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

// The interactive documentation is only exposed during development.
if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

app.UseHttpsRedirection();

// Routing must run before the rate limiter so it can see endpoint metadata
// such as [EnableRateLimiting].
app.UseRouting();

app.UseRateLimiter();

app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();

app.Run();

// Exposed so integration tests can boot the API with WebApplicationFactory.
public partial class Program { }
