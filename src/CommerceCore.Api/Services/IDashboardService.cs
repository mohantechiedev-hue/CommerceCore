using CommerceCore.Api.Dtos.Admin;

namespace CommerceCore.Api.Services;

/// <summary>
/// Admin dashboard statistics.
/// </summary>
public interface IDashboardService
{
    Task<AdminDashboardSummaryResponse> GetSummaryAsync(CancellationToken cancellationToken = default);
}