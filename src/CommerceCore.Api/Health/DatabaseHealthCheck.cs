using CommerceCore.Api.Data;
using Microsoft.Extensions.Diagnostics.HealthChecks;

namespace CommerceCore.Api.Health;

/// <summary>
/// Readiness check that verifies the API can open a connection to the configured database.
/// <para>
/// The check has its own timeout so a dead database cannot make the
/// readiness endpoint hang indefinitely. Exception details are kept out of the
/// response; the default health response writer only reports the overall status.
/// </para>
/// </summary>
public sealed class DatabaseHealthCheck : IHealthCheck
{
    private static readonly TimeSpan CheckTimeout = TimeSpan.FromSeconds(15);

    private readonly AppDbContext _dbContext;
    private readonly ILogger<DatabaseHealthCheck> _logger;

    public DatabaseHealthCheck(AppDbContext dbContext, ILogger<DatabaseHealthCheck> logger)
    {
        _dbContext = dbContext;
        _logger = logger;
    }

    public async Task<HealthCheckResult> CheckHealthAsync(
        HealthCheckContext context,
        CancellationToken cancellationToken = default)
    {
        try
        {
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
            timeout.CancelAfter(CheckTimeout);

            var canConnect = await _dbContext.Database.CanConnectAsync(timeout.Token);

            return canConnect
                ? HealthCheckResult.Healthy("The database connection is available.")
                : HealthCheckResult.Unhealthy("The database connection is unavailable.");
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            _logger.LogWarning(
                "Database readiness check timed out after {TimeoutSeconds} seconds.",
                CheckTimeout.TotalSeconds);

            return HealthCheckResult.Unhealthy("The database connection check timed out.");
        }
        catch (Exception exception)
        {
            // Log the detail for operators; do not return it to the caller.
            _logger.LogError(exception, "Database readiness check failed.");

            return HealthCheckResult.Unhealthy("The database connection check failed.");
        }
    }
}
