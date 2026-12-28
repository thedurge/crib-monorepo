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
    private static readonly HashSet<string> Languages =
        ["en-IN", "hi-IN", "kn-IN", "ta-IN", "te-IN", "ml-IN", "mr-IN", "bn-IN", "gu-IN", "pa-IN", "od-IN"];

    // GET /api/clips: recent clips across all my rooms (created in or shared to), newest first, with signed audio links.
    [HttpGet]
    public async Task<List<CallClipDto>> GetMyClips(CancellationToken ct)
    {
        var userId = User.GetSupabaseUserId();
        var myRoomIds = await db.RoomMembers
            .AsNoTracking()
            .Where(m => m.UserId == userId)
            .Select(m => m.RoomId)
            .ToListAsync(ct);

        var myRoomSet = myRoomIds.ToHashSet();

        var clips = await db.CallClips
            .AsNoTracking()
            .Include(c => c.SavedInRooms)
            .Where(c => myRoomIds.Contains(c.RoomId) || c.SavedInRooms.Any(s => myRoomIds.Contains(s.RoomId)))
            .OrderByDescending(c => c.CreatedAt)
            .Take(50)
            .ToListAsync(ct);

        var clipIds = clips.Select(c => c.Id).ToList();
        var reactions = await db.MemoryReactions
            .AsNoTracking()
            .Include(r => r.Sticker).ThenInclude(s => s.Speakers)
            .Include(r => r.Sticker).ThenInclude(s => s.SavedInRooms)
            .Where(r => clipIds.Contains(r.ClipId) && r.Sticker.Status == StickerStatus.Approved)
            .OrderBy(r => r.SlotIndex)
            .ThenBy(r => r.CreatedAt)
            .ToListAsync(ct);

        var paths = clips
            .SelectMany(c => c.Segments.Select(s => s.AudioPath))
            .Concat(reactions.Select(r => r.Sticker.AudioPath))
            .Where(p => !string.IsNullOrWhiteSpace(p))
            .Distinct()
            .ToList();

        var links = paths.Count > 0
            ? await storage.CreateLinksAsync(paths, LinkLifetime, ct)
            : new Dictionary<string, string>();

        var reactionsByClip = reactions
            .GroupBy(r => r.ClipId)
            .ToDictionary(
                g => g.Key,
                g => g.Select(r => StickersController.ToReactionDto(
                    r.Id, r.RoomId, r.SlotIndex, r.UserId, r.Sticker, links, userId, myRoomSet)).ToList());

        return [.. clips.Select(c => new CallClipDto(
            c.Id, c.SessionId, c.RoomId, c.Title, c.Reason, c.Vibe,
            c.HighlightType, c.Score, c.StartSec, c.EndSec,
            c.SpeakerIds, c.CreatedAt,
            [.. c.Segments.Select(s => new CallClipSegmentDto(
                s.Id, s.SenderId, links.GetValueOrDefault(s.AudioPath),
                s.StartSec, s.EndSec, s.DurationSec, s.Peaks, s.LanguageCode, s.AsSpoken, s.Translations))],
            [.. c.SavedInRooms.Where(s => myRoomSet.Contains(s.RoomId)).Select(s => s.RoomId)],
            reactionsByClip.GetValueOrDefault(c.Id) ?? []
        ))];
    }

    // POST /api/clips/{clipId}/rooms/{roomId}: save/share a memory to a room for everyone in it.
    [HttpPost("{clipId:guid}/rooms/{roomId:guid}")]
    public async Task<IActionResult> SaveToRoom(Guid clipId, Guid roomId, CancellationToken ct)
    {
        var userId = User.GetSupabaseUserId();
        var inTargetRoom = await db.RoomMembers.AnyAsync(m => m.RoomId == roomId && m.UserId == userId, ct);
        if (!inTargetRoom) return NotFound(new { message = "Room not found." });

        var canAccessClip = await db.CallClips.AnyAsync(
            c => c.Id == clipId && (
                c.Room.Members.Any(m => m.UserId == userId) ||
                c.SavedInRooms.Any(s => s.Room.Members.Any(m => m.UserId == userId))),
            ct);
        if (!canAccessClip) return NotFound(new { message = "Clip not found." });

        var exists = await db.RoomSavedClips.AnyAsync(s => s.RoomId == roomId && s.ClipId == clipId, ct);
        if (!exists)
        {
            db.RoomSavedClips.Add(new RoomSavedClip
            {
                RoomId = roomId,
                ClipId = clipId,
                SavedByUserId = userId,
            });
            await db.SaveChangesAsync(ct);
        }

        return NoContent();
    }

    // DELETE /api/clips/{clipId}/rooms/{roomId}: remove a saved memory from a room.
    [HttpDelete("{clipId:guid}/rooms/{roomId:guid}")]
    public async Task<IActionResult> UnsaveFromRoom(Guid clipId, Guid roomId, CancellationToken ct)
    {
        var userId = User.GetSupabaseUserId();
        var inTargetRoom = await db.RoomMembers.AnyAsync(m => m.RoomId == roomId && m.UserId == userId, ct);
        if (!inTargetRoom) return NotFound(new { message = "Room not found." });

        var saved = await db.RoomSavedClips.SingleOrDefaultAsync(s => s.RoomId == roomId && s.ClipId == clipId, ct);
        if (saved is not null)
        {
            db.RoomSavedClips.Remove(saved);
            await db.SaveChangesAsync(ct);
        }

        return NoContent();
    }

    // POST /api/clips/{clipId}/segments/{segmentId}/translations/{language}: translated once, then remembered.
    [HttpPost("{clipId:guid}/segments/{segmentId:guid}/translations/{language}")]
    public async Task<ActionResult<NoteTranslationDto>> TranslateSegment(
        Guid clipId, Guid segmentId, string language, [FromServices] ISarvamClient sarvam, CancellationToken ct)
    {
        var inEnglishLetters = language.Contains("-Latn-", StringComparison.Ordinal);
        var target = language.Replace("-Latn-", "-");
        if (!Languages.Contains(target) || (inEnglishLetters && target == "en-IN"))
            return BadRequest(new { message = "Choose a language." });

        var userId = User.GetSupabaseUserId();
        var clip = await db.CallClips
            .Include(c => c.Room).ThenInclude(r => r.Members)
            .Include(c => c.SavedInRooms).ThenInclude(s => s.Room).ThenInclude(r => r.Members)
            .SingleOrDefaultAsync(c => c.Id == clipId, ct);

        var canAccess = clip is not null && (
            clip.Room.Members.Any(m => m.UserId == userId) ||
            clip.SavedInRooms.Any(s => s.Room.Members.Any(m => m.UserId == userId)));

        if (clip is null || !canAccess)
            return NotFound(new { message = "Clip not found." });

        var idx = clip.Segments.FindIndex(s => s.Id == segmentId);
        if (idx < 0) return NotFound(new { message = "Clip segment not found." });

        var seg = clip.Segments[idx];
        if (string.IsNullOrWhiteSpace(seg.AsSpoken))
            return Conflict(new { message = "This clip segment has no transcript yet." });

        if (seg.Translations is not null && seg.Translations.TryGetValue(language, out var saved))
            return new NoteTranslationDto(saved);

        var parts = new List<string>();
        foreach (var part in SarvamText.Split(seg.AsSpoken))
        {
            var result = await sarvam.TranslateAsync(
                new TranslateRequest(part, seg.LanguageCode, target, OutputScript: inEnglishLetters ? "roman" : null), ct);
            parts.Add(result.TranslatedText);
        }
        var text = string.Join(' ', parts);

        var nextTranslations = new Dictionary<string, string>(seg.Translations ?? new()) { [language] = text };
        var updatedSegments = clip.Segments.ToList();
        updatedSegments[idx] = seg with { Translations = nextTranslations };
        clip.Segments = updatedSegments;
        await db.SaveChangesAsync(ct);

        return new NoteTranslationDto(text);
    }

    // DELETE /api/clips/{clipId}: any speaker in the clip can delete it.
    [HttpDelete("{clipId:guid}")]
    public async Task<IActionResult> DeleteClip(Guid clipId, CancellationToken ct)
    {
        var userId = User.GetSupabaseUserId();
        var clip = await db.CallClips
            .Include(c => c.Room).ThenInclude(r => r.Members)
            .Include(c => c.SavedInRooms).ThenInclude(s => s.Room).ThenInclude(r => r.Members)
            .SingleOrDefaultAsync(c => c.Id == clipId, ct);

        var canAccess = clip is not null && (
            clip.Room.Members.Any(m => m.UserId == userId) ||
            clip.SavedInRooms.Any(s => s.Room.Members.Any(m => m.UserId == userId)));

        if (clip is null || !canAccess)
            return NotFound(new { message = "Clip not found." });

        if (!clip.SpeakerIds.Contains(userId) && clip.Room.CreatedBy != userId)
            return Forbid();

        db.CallClips.Remove(clip);
        await db.SaveChangesAsync(ct);
        return NoContent();
    }
}
