using CommerceCore.Api.Dtos.Admin;
using CommerceCore.Api.Security;
using CommerceCore.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CommerceCore.Api.Controllers;

/// <summary>
/// Sales reporting for Staff and Admin users.
/// </summary>
[ApiController]
[Route("api/v1/reports")]
[Authorize(Policy = AuthorizationPolicies.StaffOrAdmin)]
public class ReportsController : ControllerBase
{
    private readonly IDashboardService _dashboardService;

    public ReportsController(IDashboardService dashboardService)
    {
        _dashboardService = dashboardService;
    }

    /// <summary>
    /// Returns sales summary: order count and revenue (from non-cancelled orders).
    /// </summary>
    [HttpGet("sales-summary")]
    [ProducesResponseType(typeof(SalesSummaryResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public async Task<IActionResult> GetSalesSummary(CancellationToken cancellationToken)
    {
        var summary = await _dashboardService.GetSummaryAsync(cancellationToken);

        var response = new SalesSummaryResponse
        {
            TotalOrders = summary.Orders.Total,
            TotalRevenue = summary.TotalRevenue,
            OrdersByStatus = summary.Orders.ByStatus,
            GeneratedAtUtc = summary.GeneratedAtUtc
        };

        return Ok(response);
    }
}
