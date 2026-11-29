using CommerceCore.Api.Data;
using CommerceCore.Api.Services;
using Microsoft.EntityFrameworkCore;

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

// Application services (business logic). Scoped: one instance per request,
// sharing that request's DbContext.
builder.Services.AddScoped<ICategoryService, CategoryService>();
builder.Services.AddScoped<IProductService, ProductService>();
builder.Services.AddScoped<ICustomerService, CustomerService>();

// Register EF Core with SQL Server. No connection is opened here;
// EF Core opens one only when a query or SaveChanges needs it.
builder.Services.AddDbContext<AppDbContext>(options =>
    options.UseSqlServer(connectionString));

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

// The interactive documentation is only exposed during development.
if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

app.UseHttpsRedirection();

app.UseAuthorization();

app.MapControllers();

app.Run();

// Exposed so integration tests can boot the API with WebApplicationFactory.
public partial class Program { }
