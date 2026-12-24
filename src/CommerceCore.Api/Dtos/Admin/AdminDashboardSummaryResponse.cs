namespace CommerceCore.Api.Dtos.Admin;

/// <summary>
/// Response for the admin dashboard summary endpoint.
/// </summary>
public class AdminDashboardSummaryResponse
{
    public CountPair Products { get; set; } = new();

    public CountPair Categories { get; set; } = new();

    public CountPair Customers { get; set; } = new();

    public OrderCounts Orders { get; set; } = new();

    public decimal TotalRevenue { get; set; }

    public DateTime GeneratedAtUtc { get; set; }
}

/// <summary>
/// A pair of total and active counts.
/// </summary>
public class CountPair
{
    public int Total { get; set; }

    public int Active { get; set; }
}

/// <summary>
/// Order counts including breakdown by status.
/// </summary>
public class OrderCounts
{
    public int Total { get; set; }

    public OrderStatusCounts ByStatus { get; set; } = new();
}

/// <summary>
/// Order counts per status. All five statuses are always present.
/// </summary>
public class OrderStatusCounts
{
    public int Pending { get; set; }

    public int Confirmed { get; set; }

    public int Shipped { get; set; }

    public int Delivered { get; set; }

    public int Cancelled { get; set; }
}

/// <summary>
/// Response for the sales summary report (Staff/Admin).
/// </summary>
public class SalesSummaryResponse
{
    public int TotalOrders { get; set; }

    public decimal TotalRevenue { get; set; }

    public OrderStatusCounts OrdersByStatus { get; set; } = new();

    public DateTime GeneratedAtUtc { get; set; }
}