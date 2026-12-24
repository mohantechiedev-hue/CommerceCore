using Microsoft.AspNetCore.Mvc;

namespace CommerceCore.Api.Controllers;

/// <summary>
/// Basic liveness endpoint. It confirms the API process is running and able
/// to handle requests. It deliberately does not query the database, so it can
/// answer even when SQL Server is unavailable.
/// </summary>
[ApiController]
[Route("api/v1/[controller]")]
public class HealthController : ControllerBase
{
    /// <summary>Returns the current health status of the API.</summary>
    [HttpGet]
    public IActionResult Get()
    {
        // The response is deliberately minimal. It is public and unauthenticated,
        // so it must not disclose the hosting environment or other internals.
        return Ok(new
        {
            status = "Healthy",
            timestampUtc = DateTime.UtcNow
        });
    }
}
