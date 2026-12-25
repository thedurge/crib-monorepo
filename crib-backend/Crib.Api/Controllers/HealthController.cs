using Crib.Api.Data;
using Microsoft.AspNetCore.Mvc;

namespace Crib.Api.Controllers;

[ApiController]
public class HealthController : ControllerBase
{
    // Is the API running? No sign-in needed.
    [HttpGet("/healthz")]
    public IActionResult Get()
    {
        return Ok(new { status = "ok", time = DateTimeOffset.UtcNow });
    }

    // Can the API reach the database?
    [HttpGet("/healthz/db")]
    public async Task<IActionResult> Database([FromServices] CribDbContext db)
    {
        var canConnect = await db.Database.CanConnectAsync();
        if (!canConnect)
        {
            return StatusCode(503, new { status = "database unreachable" });
        }
        return Ok(new { status = "ok" });
    }
}
