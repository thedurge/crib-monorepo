using Crib.Api.Data;
using Crib.Api.Models;
using Crib.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Supabase.AspNetCore.Authentication;

namespace Crib.Api.Controllers;

// Highlight clips picked by the AI from live calls.
[ApiController]
[Authorize]
[Route("api/clips")]
public class ClipsController(CribDbContext db, SupabaseStorage storage) : ControllerBase
{
    private static readonly TimeSpan LinkLifetime = TimeSpan.FromHours(1);

    // GET /api/clips: recent clips across all my rooms, newest first, with signed audio links.
    [HttpGet]
    public async Task<List<CallClipDto>> GetMyClips(CancellationToken ct)
    {
        var userId = User.GetSupabaseUserId();
        var clips = await db.CallClips
            .AsNoTracking()
            .Where(c => c.Room.Members.Any(m => m.UserId == userId))
            .OrderByDescending(c => c.CreatedAt)
            .Take(50)
            .ToListAsync(ct);

        var paths = clips
            .SelectMany(c => c.Segments.Select(s => s.AudioPath))
            .Distinct()
            .ToList();

        var links = paths.Count > 0
            ? await storage.CreateLinksAsync(paths, LinkLifetime, ct)
            : new Dictionary<string, string>();

        return [.. clips.Select(c => new CallClipDto(
            c.Id, c.SessionId, c.RoomId, c.Title, c.Reason, c.Vibe,
            c.HighlightType, c.Score, c.StartSec, c.EndSec,
            c.SpeakerIds, c.CreatedAt,
            [.. c.Segments.Select(s => new CallClipSegmentDto(
                s.Id, s.SenderId, links.GetValueOrDefault(s.AudioPath),
                s.StartSec, s.EndSec, s.DurationSec, s.Peaks, s.LanguageCode, s.AsSpoken))]
        ))];
    }

    // DELETE /api/clips/{clipId}: any speaker in the clip can delete it.
    [HttpDelete("{clipId:guid}")]
    public async Task<IActionResult> DeleteClip(Guid clipId, CancellationToken ct)
    {
        var userId = User.GetSupabaseUserId();
        var clip = await db.CallClips
            .Include(c => c.Room).ThenInclude(r => r.Members)
            .SingleOrDefaultAsync(c => c.Id == clipId, ct);

        if (clip is null || !clip.Room.Members.Any(m => m.UserId == userId))
            return NotFound(new { message = "Clip not found." });

        if (!clip.SpeakerIds.Contains(userId) && clip.Room.CreatedBy != userId)
            return Forbid();

        db.CallClips.Remove(clip);
        await db.SaveChangesAsync(ct);
        return NoContent();
    }
}
