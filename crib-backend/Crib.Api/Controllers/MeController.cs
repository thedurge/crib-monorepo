using Crib.Api.Data;
using Crib.Api.Models;
using Crib.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Crib.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/me")]
public class MeController(CribDbContext db, ProfileService profiles) : ControllerBase
{
    // GET /api/me: my profile. Creates it on the first call.
    [HttpGet]
    public async Task<ProfileDto> Get()
    {
        var profile = await profiles.GetOrCreateAsync(User);
        return new ProfileDto(profile.Id, profile.DisplayName, profile.PreferredLang);
    }

    // PUT /api/me: change my name or the language I read in.
    [HttpPut]
    public async Task<ActionResult<ProfileDto>> Update(UpdateProfileRequest request)
    {
        var name = request.DisplayName.Trim();
        if (name.Length == 0 || name.Length > 80)
        {
            return BadRequest(new { message = "Enter a name of up to 80 characters." });
        }
        if (request.PreferredLang.Length == 0 || request.PreferredLang.Length > 10)
        {
            return BadRequest(new { message = "Choose a language." });
        }

        var profile = await profiles.GetOrCreateAsync(User);
        profile.DisplayName = name;
        profile.PreferredLang = request.PreferredLang;
        await db.SaveChangesAsync();

        return new ProfileDto(profile.Id, profile.DisplayName, profile.PreferredLang);
    }
}
