using System.Net;
using System.Net.Http.Json;
using CommerceCore.Api.Data;
using CommerceCore.Api.Dtos.Admin;
using CommerceCore.Api.Models;
using CommerceCore.Api.Security;
using CommerceCore.Api.Tests.Infrastructure;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace CommerceCore.Api.Tests.Admin;

/// <summary>
/// Integration tests for the admin dashboard summary endpoint.
/// </summary>
public class DashboardSummaryTests : IClassFixture<ApiFactory>
{
    private readonly ApiFactory _factory;

    public DashboardSummaryTests(ApiFactory factory)
    {
        _factory = factory;
    }

    [Fact]
    public async Task GetSummary_Anonymous_Returns401()
    {
        var client = _factory.CreateClient();
        var response = await client.GetAsync("/api/v1/admin/dashboard/summary");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task GetSummary_CustomerToken_Returns403()
    {
        var client = AuthTestHelper.CreateCustomerClient(_factory, AuthTestHelper.UniqueEmail("cust"));
        var response = await client.GetAsync("/api/v1/admin/dashboard/summary");

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Fact]
    public async Task GetSummary_AdminToken_Returns200_WithAllCounts()
    {
        await SeedData();

        var client = AuthTestHelper.CreateAdminClient(_factory);
        var response = await client.GetAsync("/api/v1/admin/dashboard/summary");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);

        var summary = await response.Content.ReadFromJsonAsync<AdminDashboardSummaryResponse>();
        Assert.NotNull(summary);

        // Products
        Assert.Equal(3, summary!.Products.Total);
        Assert.Equal(2, summary.Products.Active);

        // Categories (3 total: 2 active + 1 inactive)
        Assert.Equal(3, summary.Categories.Total);
        Assert.Equal(2, summary.Categories.Active);

        // Customers (3 seeded + 1 from CreateAdminClient in this test run)
        Assert.Equal(4, summary.Customers.Total);
        Assert.Equal(3, summary.Customers.Active);

        // Orders
        Assert.Equal(4, summary.Orders.Total);
        Assert.Equal(1, summary.Orders.ByStatus.Pending);
        Assert.Equal(1, summary.Orders.ByStatus.Confirmed);
        Assert.Equal(1, summary.Orders.ByStatus.Shipped);
        Assert.Equal(1, summary.Orders.ByStatus.Delivered);
        Assert.Equal(0, summary.Orders.ByStatus.Cancelled);

        // GeneratedAtUtc should be recent
        Assert.True(summary.GeneratedAtUtc > DateTime.UtcNow.AddMinutes(-1));
    }

    [Fact]
    public async Task GetSummary_AllFiveStatusesPresent_EvenWhenZero()
    {
        // Seed data without Cancelled orders
        await SeedDataNoCancelled();

        var client = AuthTestHelper.CreateAdminClient(_factory);
        var response = await client.GetAsync("/api/v1/admin/dashboard/summary");

        var summary = await response.Content.ReadFromJsonAsync<AdminDashboardSummaryResponse>();
        Assert.NotNull(summary);

        // All five statuses should be present in the response
        Assert.Equal(0, summary!.Orders.ByStatus.Cancelled);
        Assert.Equal(1, summary.Orders.ByStatus.Pending);
        Assert.Equal(1, summary.Orders.ByStatus.Confirmed);
        Assert.Equal(1, summary.Orders.ByStatus.Shipped);
        Assert.Equal(1, summary.Orders.ByStatus.Delivered);
    }

    [Fact]
    public async Task GetSummary_IncludesTotalRevenue()
    {
        await SeedData();

        var client = AuthTestHelper.CreateAdminClient(_factory);
        var response = await client.GetAsync("/api/v1/admin/dashboard/summary");

        var summary = await response.Content.ReadFromJsonAsync<AdminDashboardSummaryResponse>();
        Assert.NotNull(summary);

        // Revenue should be sum of Subtotal for non-cancelled orders (10+20+30+40 = 100)
        Assert.Equal(100.00m, summary!.TotalRevenue);
    }

    [Fact]
    public async Task GetSummary_GeneratedAtUtc_IsRecent()
    {
        var client = AuthTestHelper.CreateAdminClient(_factory);
        var before = DateTime.UtcNow;

        var response = await client.GetAsync("/api/v1/admin/dashboard/summary");

        var after = DateTime.UtcNow;
        var summary = await response.Content.ReadFromJsonAsync<AdminDashboardSummaryResponse>();

        Assert.True(summary!.GeneratedAtUtc >= before.AddSeconds(-5));
        Assert.True(summary.GeneratedAtUtc <= after.AddSeconds(5));
    }

    // ========== Private helpers ==========

    private async Task SeedData()
    {
        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        // Clear existing test data
        db.Orders.RemoveRange(db.Orders);
        db.OrderItems.RemoveRange(db.OrderItems);
        db.Products.RemoveRange(db.Products.Where(p => p.Name.StartsWith("Test")));
        db.Categories.RemoveRange(db.Categories.Where(c => c.Name.StartsWith("Test")));
        db.Customers.RemoveRange(db.Customers.Where(c => c.Email.EndsWith("@dashboard.test")));
        await db.SaveChangesAsync();

        // Categories
        var cat1 = new Category { Name = "Test Category 1", IsActive = true };
        var cat2 = new Category { Name = "Test Category 2", IsActive = true };
        var cat3 = new Category { Name = "Test Category 3", IsActive = false };
        db.Categories.AddRange(cat1, cat2, cat3);
        await db.SaveChangesAsync();

        // Products
        var prod1 = new Product { Name = "Test Product 1", Sku = "TEST-001", Price = 10.00m, StockQuantity = 5, CategoryId = cat1.Id, IsActive = true, CreatedAtUtc = DateTime.UtcNow };
        var prod2 = new Product { Name = "Test Product 2", Sku = "TEST-002", Price = 20.00m, StockQuantity = 3, CategoryId = cat1.Id, IsActive = true, CreatedAtUtc = DateTime.UtcNow };
        var prod3 = new Product { Name = "Test Product 3", Sku = "TEST-003", Price = 30.00m, StockQuantity = 10, CategoryId = cat2.Id, IsActive = false, CreatedAtUtc = DateTime.UtcNow };
        db.Products.AddRange(prod1, prod2, prod3);
        await db.SaveChangesAsync();

        // Customers
        var hasher = scope.ServiceProvider.GetRequiredService<IPasswordHasher<Customer>>();
        var cust1 = new Customer { Email = "cust1@dashboard.test", FirstName = "Cust", LastName = "One", IsActive = true, CreatedAtUtc = DateTime.UtcNow, Role = Roles.Customer };
        cust1.PasswordHash = hasher.HashPassword(cust1, "Password12345");
        var cust2 = new Customer { Email = "cust2@dashboard.test", FirstName = "Cust", LastName = "Two", IsActive = true, CreatedAtUtc = DateTime.UtcNow, Role = Roles.Customer };
        cust2.PasswordHash = hasher.HashPassword(cust2, "Password12345");
        var cust3 = new Customer { Email = "cust3@dashboard.test", FirstName = "Cust", LastName = "Three", IsActive = false, CreatedAtUtc = DateTime.UtcNow, Role = Roles.Customer };
        cust3.PasswordHash = hasher.HashPassword(cust3, "Password12345");
        db.Customers.AddRange(cust1, cust2, cust3);
        await db.SaveChangesAsync();

        // Orders (one per status except Cancelled)
        var order1 = new Order { CustomerId = cust1.Id, Status = OrderStatus.Pending, Subtotal = 10.00m, CreatedAtUtc = DateTime.UtcNow, UpdatedAtUtc = DateTime.UtcNow, RowVersion = [] };
        var order2 = new Order { CustomerId = cust1.Id, Status = OrderStatus.Confirmed, Subtotal = 20.00m, CreatedAtUtc = DateTime.UtcNow, UpdatedAtUtc = DateTime.UtcNow, RowVersion = [] };
        var order3 = new Order { CustomerId = cust2.Id, Status = OrderStatus.Shipped, Subtotal = 30.00m, CreatedAtUtc = DateTime.UtcNow, UpdatedAtUtc = DateTime.UtcNow, RowVersion = [] };
        var order4 = new Order { CustomerId = cust2.Id, Status = OrderStatus.Delivered, Subtotal = 40.00m, CreatedAtUtc = DateTime.UtcNow, UpdatedAtUtc = DateTime.UtcNow, RowVersion = [] };
        db.Orders.AddRange(order1, order2, order3, order4);
        await db.SaveChangesAsync();

        // Order items
        db.OrderItems.AddRange(
            new OrderItem { OrderId = order1.Id, ProductId = prod1.Id, ProductName = prod1.Name, ProductSku = prod1.Sku, UnitPrice = prod1.Price, Quantity = 1 },
            new OrderItem { OrderId = order2.Id, ProductId = prod2.Id, ProductName = prod2.Name, ProductSku = prod2.Sku, UnitPrice = prod2.Price, Quantity = 1 },
            new OrderItem { OrderId = order3.Id, ProductId = prod1.Id, ProductName = prod1.Name, ProductSku = prod1.Sku, UnitPrice = prod1.Price, Quantity = 1 },
            new OrderItem { OrderId = order4.Id, ProductId = prod2.Id, ProductName = prod2.Name, ProductSku = prod2.Sku, UnitPrice = prod2.Price, Quantity = 1 }
        );
        await db.SaveChangesAsync();
    }

    private async Task SeedDataNoCancelled()
    {
        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        // Clear
        db.Orders.RemoveRange(db.Orders);
        db.OrderItems.RemoveRange(db.OrderItems);
        await db.SaveChangesAsync();

        // Just create orders with 4 statuses (no Cancelled)
        var hasher = scope.ServiceProvider.GetRequiredService<IPasswordHasher<Customer>>();
        var cust = new Customer { Email = "cust@dashboard.test", FirstName = "Cust", LastName = "One", IsActive = true, CreatedAtUtc = DateTime.UtcNow, Role = Roles.Customer };
        cust.PasswordHash = hasher.HashPassword(cust, "Password12345");
        db.Customers.Add(cust);
        await db.SaveChangesAsync();

        // Create a category first (required for product)
        var cat = new Category { Name = "Test Category NoCancelled", IsActive = true };
        db.Categories.Add(cat);
        await db.SaveChangesAsync();

        var prod = new Product { Name = "Test Prod", Sku = "TEST-001", Price = 10.00m, StockQuantity = 5, CategoryId = cat.Id, IsActive = true, CreatedAtUtc = DateTime.UtcNow };
        db.Products.Add(prod);
        await db.SaveChangesAsync();

        var order1 = new Order { CustomerId = cust.Id, Status = OrderStatus.Pending, Subtotal = 10.00m, CreatedAtUtc = DateTime.UtcNow, UpdatedAtUtc = DateTime.UtcNow, RowVersion = [] };
        var order2 = new Order { CustomerId = cust.Id, Status = OrderStatus.Confirmed, Subtotal = 10.00m, CreatedAtUtc = DateTime.UtcNow, UpdatedAtUtc = DateTime.UtcNow, RowVersion = [] };
        var order3 = new Order { CustomerId = cust.Id, Status = OrderStatus.Shipped, Subtotal = 10.00m, CreatedAtUtc = DateTime.UtcNow, UpdatedAtUtc = DateTime.UtcNow, RowVersion = [] };
        var order4 = new Order { CustomerId = cust.Id, Status = OrderStatus.Delivered, Subtotal = 10.00m, CreatedAtUtc = DateTime.UtcNow, UpdatedAtUtc = DateTime.UtcNow, RowVersion = [] };
        db.Orders.AddRange(order1, order2, order3, order4);
        await db.SaveChangesAsync();

        db.OrderItems.AddRange(
            new OrderItem { OrderId = order1.Id, ProductId = prod.Id, ProductName = prod.Name, ProductSku = prod.Sku, UnitPrice = prod.Price, Quantity = 1 },
            new OrderItem { OrderId = order2.Id, ProductId = prod.Id, ProductName = prod.Name, ProductSku = prod.Sku, UnitPrice = prod.Price, Quantity = 1 },
            new OrderItem { OrderId = order3.Id, ProductId = prod.Id, ProductName = prod.Name, ProductSku = prod.Sku, UnitPrice = prod.Price, Quantity = 1 },
            new OrderItem { OrderId = order4.Id, ProductId = prod.Id, ProductName = prod.Name, ProductSku = prod.Sku, UnitPrice = prod.Price, Quantity = 1 }
        );
        await db.SaveChangesAsync();
    }
}