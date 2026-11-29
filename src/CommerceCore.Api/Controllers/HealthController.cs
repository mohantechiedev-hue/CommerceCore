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
    private readonly IWebHostEnvironment _environment;

    public HealthController(IWebHostEnvironment environment)
    {
        _environment = environment;
    }

    /// <summary>Returns the current health status of the API.</summary>
    [HttpGet]
    public IActionResult Get()
    {
        return Ok(new
        {
            status = "Healthy",
            environment = _environment.EnvironmentName,
            timestampUtc = DateTime.UtcNow
        });
    }
}
