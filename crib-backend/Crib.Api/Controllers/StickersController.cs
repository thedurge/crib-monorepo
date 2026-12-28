using Crib.Api.Data;
using Crib.Api.Models;
using Crib.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Supabase.AspNetCore.Authentication;

namespace Crib.Api.Controllers;

[ApiController]
[Authorize]
[Route("api")]
public class StickersController(CribDbContext db, SupabaseStorage storage) : ControllerBase
{
    private static readonly TimeSpan LinkLifetime = TimeSpan.FromHours(1);

    // GET /api/stickers/feed: pending and approved stickers for rooms the user is a member of, newest first.
    [HttpGet("stickers/feed")]
    public async Task<List<StickerDto>> GetFeed(CancellationToken ct)
    {
        var userId = User.GetSupabaseUserId();
        var myRoomIds = await GetMyRoomIdsAsync(userId, ct);
        var myRoomSet = myRoomIds.ToHashSet();

        var stickers = await db.Stickers
            .AsNoTracking()
            .Include(s => s.Speakers)
            .Include(s => s.SavedInRooms)
            .Where(s => s.Status != StickerStatus.Rejected && (
                myRoomIds.Contains(s.SourceRoomId) ||
                (s.Status == StickerStatus.Approved && s.SavedInRooms.Any(r => myRoomIds.Contains(r.RoomId)))))
            .OrderByDescending(s => s.CreatedAt)
            .Take(100)
            .ToListAsync(ct);

        var links = await SignPathsAsync(stickers.Select(s => s.AudioPath), ct);
        return [.. stickers.Select(s => ToDto(s, links, userId, myRoomSet))];
    }

    // GET /api/rooms/{roomId}/stickers: approved stickers saved in this room.
    [HttpGet("rooms/{roomId:guid}/stickers")]
    public async Task<ActionResult<List<StickerDto>>> GetRoomStickers(Guid roomId, CancellationToken ct)
    {
        var userId = User.GetSupabaseUserId();
        var myRoomIds = await GetMyRoomIdsAsync(userId, ct);
        var myRoomSet = myRoomIds.ToHashSet();
        if (!myRoomSet.Contains(roomId))
        {
            return NotFound(new { message = "Room not found." });
        }

        var saved = await db.RoomSavedStickers
            .AsNoTracking()
            .Include(rs => rs.Sticker).ThenInclude(s => s.Speakers)
            .Include(rs => rs.Sticker).ThenInclude(s => s.SavedInRooms)
            .Where(rs => rs.RoomId == roomId && rs.Sticker.Status == StickerStatus.Approved)
            .OrderByDescending(rs => rs.SavedAt)
            .Select(rs => rs.Sticker)
            .ToListAsync(ct);

        var links = await SignPathsAsync(saved.Select(s => s.AudioPath), ct);
        return saved.Select(s => ToDto(s, links, userId, myRoomSet)).ToList();
    }

    // POST /api/stickers/{stickerId}/rooms/{roomId}: approve (if pending) and save sticker to room.
    [HttpPost("stickers/{stickerId:guid}/rooms/{roomId:guid}")]
    public async Task<ActionResult<StickerDto>> SaveToRoom(Guid stickerId, Guid roomId, CancellationToken ct)
    {
        var userId = User.GetSupabaseUserId();
        var myRoomIds = await GetMyRoomIdsAsync(userId, ct);
        var myRoomSet = myRoomIds.ToHashSet();
        if (!myRoomSet.Contains(roomId))
        {
            return NotFound(new { message = "Room not found." });
        }

        var sticker = await db.Stickers
            .Include(s => s.Speakers)
            .Include(s => s.SavedInRooms)
            .SingleOrDefaultAsync(s => s.Id == stickerId, ct);

        if (sticker is null)
        {
            return NotFound(new { message = "Sticker not found." });
        }

        var canAccess = myRoomSet.Contains(sticker.SourceRoomId) ||
            sticker.SavedInRooms.Any(rs => myRoomSet.Contains(rs.RoomId));
        if (!canAccess)
        {
            return NotFound(new { message = "Sticker not found." });
        }

        if (sticker.Status == StickerStatus.Rejected)
        {
            return Conflict(new { message = "This sticker was rejected." });
        }

        var changed = false;
        if (sticker.Status == StickerStatus.Pending)
        {
            sticker.Status = StickerStatus.Approved;
            sticker.ApprovedAt = DateTimeOffset.UtcNow;
            changed = true;
        }

        if (!sticker.SavedInRooms.Any(rs => rs.RoomId == roomId))
        {
            sticker.SavedInRooms.Add(new RoomSavedSticker
            {
                RoomId = roomId,
                StickerId = stickerId,
                SavedByUserId = userId,
            });
            changed = true;
        }

        if (changed)
        {
            await db.SaveChangesAsync(ct);
        }

        var links = await SignPathsAsync([sticker.AudioPath], ct);
        return ToDto(sticker, links, userId, myRoomSet);
    }

    // DELETE /api/stickers/{stickerId}/rooms/{roomId}: any member of roomId can unsave.
    [HttpDelete("stickers/{stickerId:guid}/rooms/{roomId:guid}")]
    public async Task<IActionResult> UnsaveFromRoom(Guid stickerId, Guid roomId, CancellationToken ct)
    {
        var userId = User.GetSupabaseUserId();
        if (!await db.RoomMembers.AnyAsync(m => m.RoomId == roomId && m.UserId == userId, ct))
        {
            return NotFound(new { message = "Room not found." });
        }

        var saved = await db.RoomSavedStickers
            .SingleOrDefaultAsync(rs => rs.RoomId == roomId && rs.StickerId == stickerId, ct);
        if (saved is not null)
        {
            db.RoomSavedStickers.Remove(saved);
            await db.SaveChangesAsync(ct);
        }

        return NoContent();
    }

    // POST /api/stickers/{stickerId}/reject: speaker-only. Rejects sticker and removes saves & reactions.
    [HttpPost("stickers/{stickerId:guid}/reject")]
    public async Task<IActionResult> Reject(Guid stickerId, CancellationToken ct)
    {
        var userId = User.GetSupabaseUserId();
        var sticker = await db.Stickers
            .Include(s => s.Speakers)
            .Include(s => s.SavedInRooms)
            .Include(s => s.NoteReactions)
            .Include(s => s.MemoryReactions)
            .SingleOrDefaultAsync(s => s.Id == stickerId, ct);

        if (sticker is null)
        {
            return NotFound(new { message = "Sticker not found." });
        }

        if (!sticker.Speakers.Any(sp => sp.UserId == userId))
        {
            return Forbid();
        }

        var audioPathToDelete = sticker.AudioPath;
        sticker.Status = StickerStatus.Rejected;
        sticker.RejectedAt = DateTimeOffset.UtcNow;
        db.RoomSavedStickers.RemoveRange(sticker.SavedInRooms);
        db.NoteReactions.RemoveRange(sticker.NoteReactions);
        db.MemoryReactions.RemoveRange(sticker.MemoryReactions);
        await db.SaveChangesAsync(ct);

        await TryDeleteDedicatedStickerAudioAsync(audioPathToDelete, ct);
        return NoContent();
    }

    // DELETE /api/stickers/{stickerId}: speaker-only. Hard-deletes sticker (cascades).
    [HttpDelete("stickers/{stickerId:guid}")]
    public async Task<IActionResult> Delete(Guid stickerId, CancellationToken ct)
    {
        var userId = User.GetSupabaseUserId();
        var sticker = await db.Stickers
            .Include(s => s.Speakers)
            .SingleOrDefaultAsync(s => s.Id == stickerId, ct);

        if (sticker is null)
        {
            return NotFound(new { message = "Sticker not found." });
        }

        if (!sticker.Speakers.Any(sp => sp.UserId == userId))
        {
            return Forbid();
        }

        var audioPathToDelete = sticker.AudioPath;
        db.Stickers.Remove(sticker);
        await db.SaveChangesAsync(ct);

        await TryDeleteDedicatedStickerAudioAsync(audioPathToDelete, ct);
        return NoContent();
    }

    // POST /api/rooms/{roomId}/stickers/detect: trigger sticker detection for a room.
    [HttpPost("rooms/{roomId:guid}/stickers/detect")]
    public async Task<ActionResult<List<StickerDto>>> DetectForRoom(
        Guid roomId,
        [FromServices] IStickerDetectionService detector,
        CancellationToken ct)
    {
        var userId = User.GetSupabaseUserId();
        var myRoomIds = await GetMyRoomIdsAsync(userId, ct);
        var myRoomSet = myRoomIds.ToHashSet();
        if (!myRoomSet.Contains(roomId))
        {
            return NotFound(new { message = "Room not found." });
        }

        var detected = await detector.DetectForRoomAsync(roomId, ct);
        if (detected.Count == 0)
        {
            return new List<StickerDto>();
        }

        var ids = detected.Select(s => s.Id).ToList();
        var loaded = await db.Stickers
            .AsNoTracking()
            .Include(s => s.Speakers)
            .Include(s => s.SavedInRooms)
            .Where(s => ids.Contains(s.Id))
            .OrderByDescending(s => s.CreatedAt)
            .ToListAsync(ct);

        var links = await SignPathsAsync(loaded.Select(s => s.AudioPath), ct);
        return loaded.Select(s => ToDto(s, links, userId, myRoomSet)).ToList();
    }

    // PUT /api/notes/{noteId}/reaction: upsert caller's single sticker reaction on a voice note.
    [HttpPut("notes/{noteId:guid}/reaction")]
    public async Task<ActionResult<ReactionStickerDto>> UpsertNoteReaction(
        Guid noteId, UpsertReactionRequest request, CancellationToken ct)
    {
        var userId = User.GetSupabaseUserId();
        var myRoomIds = await GetMyRoomIdsAsync(userId, ct);
        var myRoomSet = myRoomIds.ToHashSet();
        if (!myRoomSet.Contains(request.RoomId))
        {
            return NotFound(new { message = "Room not found." });
        }

        var note = await db.VoiceNotes
            .AsNoTracking()
            .SingleOrDefaultAsync(n => n.Id == noteId && n.RoomId == request.RoomId && n.Status != VoiceNoteStatus.Uploading, ct);
        if (note is null)
        {
            return NotFound(new { message = "Voice note not found." });
        }

        var sticker = await db.Stickers
            .AsNoTracking()
            .Include(s => s.Speakers)
            .Include(s => s.SavedInRooms)
            .SingleOrDefaultAsync(s => s.Id == request.StickerId, ct);
        if (sticker is null || sticker.Status != StickerStatus.Approved ||
            !sticker.SavedInRooms.Any(rs => rs.RoomId == request.RoomId))
        {
            return BadRequest(new { message = "Sticker must be approved and saved in this room." });
        }

        var existingReactions = await db.NoteReactions
            .Where(r => r.NoteId == noteId)
            .ToListAsync(ct);

        var mine = existingReactions.SingleOrDefault(r => r.UserId == userId);
        var wantBack = string.Equals(request.Side, "back", StringComparison.OrdinalIgnoreCase);
        if (mine is not null)
        {
            mine.StickerId = sticker.Id;
            mine.RoomId = request.RoomId;
            if (request.Side is not null && (wantBack != (mine.SlotIndex >= 6)))
            {
                var usedSlots = existingReactions.Where(r => r.Id != mine.Id).Select(r => r.SlotIndex).ToList();
                mine.SlotIndex = PickSlotIndex(usedSlots, request.Side);
            }
        }
        else
        {
            var usedSlots = existingReactions.Select(r => r.SlotIndex).ToList();
            var slotIndex = PickSlotIndex(usedSlots, request.Side);
            mine = new NoteReaction
            {
                NoteId = noteId,
                StickerId = sticker.Id,
                UserId = userId,
                RoomId = request.RoomId,
                SlotIndex = slotIndex,
            };
            db.NoteReactions.Add(mine);
        }

        await db.SaveChangesAsync(ct);

        var links = await SignPathsAsync([sticker.AudioPath], ct);
        return ToReactionDto(mine.Id, mine.RoomId, mine.SlotIndex, mine.UserId, sticker, links, userId, myRoomSet);
    }

    // DELETE /api/notes/{noteId}/reaction: remove caller's reaction from a voice note.
    [HttpDelete("notes/{noteId:guid}/reaction")]
    public async Task<IActionResult> DeleteNoteReaction(Guid noteId, CancellationToken ct)
    {
        var userId = User.GetSupabaseUserId();
        var mine = await db.NoteReactions
            .SingleOrDefaultAsync(r => r.NoteId == noteId && r.UserId == userId, ct);
        if (mine is not null)
        {
            db.NoteReactions.Remove(mine);
            await db.SaveChangesAsync(ct);
        }

        return NoContent();
    }

    // PUT /api/clips/{clipId}/reaction: upsert caller's single sticker reaction on a memory clip.
    [HttpPut("clips/{clipId:guid}/reaction")]
    public async Task<ActionResult<ReactionStickerDto>> UpsertClipReaction(
        Guid clipId, UpsertReactionRequest request, CancellationToken ct)
    {
        var userId = User.GetSupabaseUserId();
        var myRoomIds = await GetMyRoomIdsAsync(userId, ct);
        var myRoomSet = myRoomIds.ToHashSet();
        if (!myRoomSet.Contains(request.RoomId))
        {
            return NotFound(new { message = "Room not found." });
        }

        var canAccessClip = await db.CallClips.AnyAsync(
            c => c.Id == clipId && (
                c.RoomId == request.RoomId ||
                c.SavedInRooms.Any(s => s.RoomId == request.RoomId)),
            ct);
        if (!canAccessClip)
        {
            return NotFound(new { message = "Clip not found." });
        }

        var sticker = await db.Stickers
            .AsNoTracking()
            .Include(s => s.Speakers)
            .Include(s => s.SavedInRooms)
            .SingleOrDefaultAsync(s => s.Id == request.StickerId, ct);
        if (sticker is null || sticker.Status != StickerStatus.Approved ||
            !sticker.SavedInRooms.Any(rs => rs.RoomId == request.RoomId))
        {
            return BadRequest(new { message = "Sticker must be approved and saved in this room." });
        }

        var existingReactions = await db.MemoryReactions
            .Where(r => r.ClipId == clipId)
            .ToListAsync(ct);

        var mine = existingReactions.SingleOrDefault(r => r.UserId == userId);
        var wantBack = string.Equals(request.Side, "back", StringComparison.OrdinalIgnoreCase);
        if (mine is not null)
        {
            mine.StickerId = sticker.Id;
            mine.RoomId = request.RoomId;
            if (request.Side is not null && (wantBack != (mine.SlotIndex >= 6)))
            {
                var usedSlots = existingReactions.Where(r => r.Id != mine.Id).Select(r => r.SlotIndex).ToList();
                mine.SlotIndex = PickSlotIndex(usedSlots, request.Side);
            }
        }
        else
        {
            var usedSlots = existingReactions.Select(r => r.SlotIndex).ToList();
            var slotIndex = PickSlotIndex(usedSlots, request.Side);
            mine = new MemoryReaction
            {
                ClipId = clipId,
                StickerId = sticker.Id,
                UserId = userId,
                RoomId = request.RoomId,
                SlotIndex = slotIndex,
            };
            db.MemoryReactions.Add(mine);
        }

        await db.SaveChangesAsync(ct);

        var links = await SignPathsAsync([sticker.AudioPath], ct);
        return ToReactionDto(mine.Id, mine.RoomId, mine.SlotIndex, mine.UserId, sticker, links, userId, myRoomSet);
    }

    // DELETE /api/clips/{clipId}/reaction: remove caller's reaction from a memory clip.
    [HttpDelete("clips/{clipId:guid}/reaction")]
    public async Task<IActionResult> DeleteClipReaction(Guid clipId, CancellationToken ct)
    {
        var userId = User.GetSupabaseUserId();
        var mine = await db.MemoryReactions
            .SingleOrDefaultAsync(r => r.ClipId == clipId && r.UserId == userId, ct);
        if (mine is not null)
        {
            db.MemoryReactions.Remove(mine);
            await db.SaveChangesAsync(ct);
        }

        return NoContent();
    }

    private Task<List<Guid>> GetMyRoomIdsAsync(Guid userId, CancellationToken ct) =>
        db.RoomMembers
            .AsNoTracking()
            .Where(m => m.UserId == userId)
            .Select(m => m.RoomId)
            .ToListAsync(ct);

    private async Task<Dictionary<string, string>> SignPathsAsync(IEnumerable<string> paths, CancellationToken ct)
    {
        var distinct = paths.Where(p => !string.IsNullOrWhiteSpace(p)).Distinct().ToList();
        return distinct.Count > 0
            ? await storage.CreateLinksAsync(distinct, LinkLifetime, ct)
            : new Dictionary<string, string>();
    }

    private async Task TryDeleteDedicatedStickerAudioAsync(string? audioPath, CancellationToken ct)
    {
        if (!storage.IsConfigured ||
            string.IsNullOrWhiteSpace(audioPath) ||
            !audioPath.StartsWith("stickers/", StringComparison.Ordinal))
        {
            return;
        }

        try
        {
            await storage.DeleteAsync([audioPath], ct);
        }
        catch
        {
            // Best-effort storage cleanup.
        }
    }

    private static int PickSlotIndex(IReadOnlyCollection<int> usedSlots, string? side = null)
    {
        var slotCounts = new Dictionary<int, int>();
        foreach (var slot in usedSlots)
        {
            slotCounts[slot] = slotCounts.GetValueOrDefault(slot) + 1;
        }

        var isExplicitBack = string.Equals(side, "back", StringComparison.OrdinalIgnoreCase);
        var isExplicitFront = string.Equals(side, "front", StringComparison.OrdinalIgnoreCase);
        var start = isExplicitBack ? 6 : 0;

        for (var i = start; i < start + 6; i++)
        {
            if (!slotCounts.ContainsKey(i)) return i;
        }

        if (!isExplicitFront && !isExplicitBack)
        {
            for (var i = 6; i < 12; i++)
            {
                if (!slotCounts.ContainsKey(i)) return i;
            }

            return Enumerable.Range(0, 12)
                .OrderBy(s => slotCounts.GetValueOrDefault(s))
                .ThenBy(s => s)
                .First();
        }

        return Enumerable.Range(start, 6)
            .OrderBy(s => slotCounts.GetValueOrDefault(s))
            .ThenBy(s => s)
            .First();
    }

    private static StickerDto ToDto(
        Sticker sticker,
        Dictionary<string, string> links,
        Guid currentUserId,
        HashSet<Guid> myRoomSet)
    {
        var speakerIds = sticker.Speakers.Select(sp => sp.UserId).ToList();
        var savedToRoomIds = sticker.SavedInRooms
            .Where(rs => myRoomSet.Contains(rs.RoomId))
            .Select(rs => rs.RoomId)
            .ToList();

        return new StickerDto(
            sticker.Id,
            sticker.SourceRoomId,
            sticker.PhraseKey,
            sticker.DisplayText,
            sticker.Type,
            sticker.Status,
            links.GetValueOrDefault(sticker.AudioPath),
            sticker.StartSec,
            sticker.EndSec,
            sticker.DurationSec,
            sticker.AccentColor,
            speakerIds,
            savedToRoomIds,
            speakerIds.Contains(currentUserId),
            sticker.CreatedAt,
            sticker.ApprovedAt);
    }

    internal static ReactionStickerDto ToReactionDto(
        Guid reactionId,
        Guid roomId,
        int slotIndex,
        Guid reactorUserId,
        Sticker sticker,
        Dictionary<string, string> links,
        Guid currentUserId,
        HashSet<Guid> myRoomSet)
    {
        var canSave = myRoomSet.Contains(sticker.SourceRoomId) ||
            sticker.SavedInRooms.Any(rs => myRoomSet.Contains(rs.RoomId));

        return new ReactionStickerDto(
            reactionId,
            sticker.Id,
            roomId,
            slotIndex,
            reactorUserId == currentUserId,
            canSave,
            sticker.DisplayText,
            sticker.Type,
            [.. sticker.Speakers.Select(sp => sp.UserId)],
            links.GetValueOrDefault(sticker.AudioPath),
            sticker.StartSec,
            sticker.EndSec,
            sticker.DurationSec,
            sticker.AccentColor);
    }
}
