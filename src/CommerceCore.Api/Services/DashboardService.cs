using CommerceCore.Api.Data;
using CommerceCore.Api.Dtos.Admin;
using CommerceCore.Api.Models;
using CommerceCore.Api.Security;
using Microsoft.EntityFrameworkCore;

namespace CommerceCore.Api.Services;

/// <summary>
/// Provides aggregated counts for the admin dashboard and sales reports.
/// </summary>
public class DashboardService : IDashboardService
{
    private readonly AppDbContext _db;

    public DashboardService(AppDbContext db)
    {
        _db = db;
    }

    public async Task<AdminDashboardSummaryResponse> GetSummaryAsync(CancellationToken cancellationToken = default)
    {
        var now = DateTime.UtcNow;

        // Products: total and active
        var productsTotal = await _db.Products.CountAsync(cancellationToken);
        var productsActive = await _db.Products.CountAsync(p => p.IsActive, cancellationToken);

        // Categories: total and active
        var categoriesTotal = await _db.Categories.CountAsync(cancellationToken);
        var categoriesActive = await _db.Categories.CountAsync(c => c.IsActive, cancellationToken);

        // Customers: total and active (only Role == Customer, not staff/admins)
        var customersTotal = await _db.Customers.CountAsync(c => c.Role == Roles.Customer, cancellationToken);
        var customersActive = await _db.Customers.CountAsync(c => c.Role == Roles.Customer && c.IsActive, cancellationToken);

        // Orders: total and by status
        var ordersTotal = await _db.Orders.CountAsync(cancellationToken);

        var ordersByStatus = await _db.Orders
            .GroupBy(o => o.Status)
            .Select(g => new { Status = g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.Status, x => x.Count, cancellationToken);

        var byStatus = new OrderStatusCounts
        {
            Pending = ordersByStatus.GetValueOrDefault(OrderStatus.Pending, 0),
            Confirmed = ordersByStatus.GetValueOrDefault(OrderStatus.Confirmed, 0),
            Shipped = ordersByStatus.GetValueOrDefault(OrderStatus.Shipped, 0),
            Delivered = ordersByStatus.GetValueOrDefault(OrderStatus.Delivered, 0),
            Cancelled = ordersByStatus.GetValueOrDefault(OrderStatus.Cancelled, 0)
        };

        // Revenue: sum of Subtotal for non-cancelled orders
        var totalRevenue = await _db.Orders
            .Where(o => o.Status != OrderStatus.Cancelled)
            .SumAsync(o => o.Subtotal, cancellationToken);

        return new AdminDashboardSummaryResponse
        {
            Products = new CountPair { Total = productsTotal, Active = productsActive },
            Categories = new CountPair { Total = categoriesTotal, Active = categoriesActive },
            Customers = new CountPair { Total = customersTotal, Active = customersActive },
            Orders = new OrderCounts
            {
                Total = ordersTotal,
                ByStatus = byStatus
            },
            TotalRevenue = totalRevenue,
            GeneratedAtUtc = now
        };
    }
}