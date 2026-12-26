using System.Text.RegularExpressions;
using Crib.Api.Data;
using Crib.Api.Models;
using Crib.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Crib.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/me")]
public partial class MeController(CribDbContext db, ProfileService profiles, Pictures pictures) : ControllerBase
{
    // The same names as BUBBLE_FONTS and BUBBLE_PATTERNS in the React app.
    private static readonly string[] Fonts = ["plain", "rounded", "handwritten", "poster"];
    private static readonly string[] Patterns = ["none", "kolam", "dots", "stripes", "checks"];

    // GET /api/me: my profile. Creates it on the first call.
    [HttpGet]
    public async Task<ProfileDto> Get(CancellationToken ct)
    {
        return await ToDtoAsync(await profiles.GetOrCreateAsync(User), ct);
    }

    // PUT /api/me: change my name or the language I read in.
    [HttpPut]
    public async Task<ActionResult<ProfileDto>> Update(UpdateProfileRequest request, CancellationToken ct)
    {
        var name = request.DisplayName.Trim();
        if (name.Length == 0 || name.Length > 80)
        {
            return BadRequest(new { message = "Enter a name of up to 80 characters." });
        }
        if (request.PreferredLang.Length == 0 || request.PreferredLang.Length > 10 ||
            request.TranscriptLang is { Length: 0 or > 10 })
        {
            return BadRequest(new { message = "Choose a language." });
        }

        var profile = await profiles.GetOrCreateAsync(User);
        profile.DisplayName = name;
        profile.PreferredLang = request.PreferredLang;
        profile.TranscriptLang = request.TranscriptLang ?? profile.TranscriptLang;
        await db.SaveChangesAsync(ct);

        return await ToDtoAsync(profile, ct);
    }

    // PUT /api/me/bubble: how my speech bubble looks to everyone in my rooms.
    [HttpPut("bubble")]
    public async Task<ActionResult<BubbleStyle>> SetBubble(BubbleStyle bubble, CancellationToken ct)
    {
        if (!HexColour().IsMatch(bubble.Fill) || !HexColour().IsMatch(bubble.Ink) ||
            !Fonts.Contains(bubble.Font) || !Patterns.Contains(bubble.Pattern))
        {
            return BadRequest(new { message = "That bubble style is not one we know." });
        }

        var profile = await profiles.GetOrCreateAsync(User);
        profile.Bubble = bubble;
        await db.SaveChangesAsync(ct);
        return bubble;
    }

    // PUT /api/me/photo: the body is the JPEG itself.
    [HttpPut("photo")]
    [Consumes("image/jpeg")]
    [RequestSizeLimit(Pictures.MaxBytes)]
    [EnableRateLimiting("notes")]
    public async Task<ActionResult<PhotoDto>> SetPhoto(CancellationToken ct)
    {
        var profile = await profiles.GetOrCreateAsync(User);
        var path = await pictures.SaveAsync($"people/{profile.Id}", Request, ct);
        if (path is null) return BadRequest(new { message = "That file is not a picture we can use." });

        var old = profile.PhotoPath;
        profile.PhotoPath = path;
        await db.SaveChangesAsync(ct);
        await pictures.DeleteAsync(old);
        return new PhotoDto(await pictures.LinkAsync(path, ct));
    }

    [HttpDelete("photo")]
    public async Task<IActionResult> RemovePhoto(CancellationToken ct)
    {
        var profile = await profiles.GetOrCreateAsync(User);
        var old = profile.PhotoPath;
        profile.PhotoPath = null;
        await db.SaveChangesAsync(ct);
        await pictures.DeleteAsync(old);
        return NoContent();
    }

    private async Task<ProfileDto> ToDtoAsync(Profile profile, CancellationToken ct) => new(
        profile.Id, profile.DisplayName, profile.PreferredLang, profile.TranscriptLang, profile.Bubble,
        await pictures.LinkAsync(profile.PhotoPath, ct));

    [GeneratedRegex(@"^#[0-9a-fA-F]{6}\z")]
    private static partial Regex HexColour();
}
