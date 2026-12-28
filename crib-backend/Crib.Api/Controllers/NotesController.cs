using Crib.Api.Data;
using Crib.Api.Models;
using Crib.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.ModelBinding;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Supabase.AspNetCore.Authentication;

namespace Crib.Api.Controllers;

// Sending a note takes three steps, so the audio itself never passes through this server:
//   1. POST /api/rooms/{roomId}/notes   answers with a one-time upload token
//   2. the browser uploads the audio straight to Supabase
//   3. POST /api/notes/{id}/complete    makes the note visible and queues its transcript
[ApiController]
[Authorize]
[Route("api")]
public class NotesController(CribDbContext db, SupabaseStorage storage, TranscriptQueue queue) : ControllerBase
{
    private const int MaxDurationSec = 610;
    private const int MaxPeaks = 100;
    private static readonly TimeSpan LinkLifetime = TimeSpan.FromHours(1);

    // The languages Sarvam's translation model can write.
    private static readonly HashSet<string> Languages =
        ["en-IN", "hi-IN", "kn-IN", "ta-IN", "te-IN", "ml-IN", "mr-IN", "bn-IN", "gu-IN", "pa-IN", "od-IN"];

    // GET /api/notes: the newest notes across all my rooms, oldest first, with private links to the audio.
    [HttpGet("notes")]
    public async Task<List<VoiceNoteDto>> GetMyNotes(CancellationToken ct)
    {
        var userId = User.GetSupabaseUserId();
        var notes = await MyNotes()
            .AsNoTracking()
            .Where(n => n.Status != VoiceNoteStatus.Uploading)
            .OrderByDescending(n => n.CreatedAt)
            .Take(200)
            .ToListAsync(ct);
        notes.Reverse();

        var noteIds = notes.Select(n => n.Id).ToList();
        var heardIds = await db.VoiceNoteReads
            .AsNoTracking()
            .Where(r => r.UserId == userId && noteIds.Contains(r.NoteId))
            .Select(r => r.NoteId)
            .ToHashSetAsync(ct);

        var myRoomSet = (await db.RoomMembers
            .AsNoTracking()
            .Where(m => m.UserId == userId)
            .Select(m => m.RoomId)
            .ToListAsync(ct)).ToHashSet();

        var reactions = await db.NoteReactions
            .AsNoTracking()
            .Include(r => r.Sticker).ThenInclude(s => s.Speakers)
            .Include(r => r.Sticker).ThenInclude(s => s.SavedInRooms)
            .Where(r => noteIds.Contains(r.NoteId) && r.Sticker.Status == StickerStatus.Approved)
            .OrderBy(r => r.SlotIndex)
            .ThenBy(r => r.CreatedAt)
            .ToListAsync(ct);

        var paths = notes.Select(n => n.AudioPath)
            .Concat(reactions.Select(r => r.Sticker.AudioPath))
            .Where(p => !string.IsNullOrWhiteSpace(p))
            .Distinct()
            .ToList();

        var links = paths.Count > 0
            ? await storage.CreateLinksAsync(paths, LinkLifetime, ct)
            : new Dictionary<string, string>();

        var reactionsByNote = reactions
            .GroupBy(r => r.NoteId)
            .ToDictionary(
                g => g.Key,
                g => g.Select(r => StickersController.ToReactionDto(
                    r.Id, r.RoomId, r.SlotIndex, r.UserId, r.Sticker, links, userId, myRoomSet)).ToList());

        return [.. notes.Select(n => ToDto(
            n, links, isHeard: n.SenderId == userId || heardIds.Contains(n.Id),
            reactionsByNote.GetValueOrDefault(n.Id) ?? []))];
    }

    // GET /api/rooms/{roomId}/notes: paginated notes for one room, oldest first.
    [HttpGet("rooms/{roomId:guid}/notes")]
    public async Task<ActionResult<PaginatedNotesDto>> GetRoomNotes(
        Guid roomId,
        [FromQuery] DateTimeOffset? before,
        [FromQuery] int limit = 30,
        CancellationToken ct = default)
    {
        var userId = User.GetSupabaseUserId();
        if (!await db.RoomMembers.AnyAsync(m => m.RoomId == roomId && m.UserId == userId, ct))
        {
            return NotFound(new { message = "Room not found." });
        }

        var take = Math.Clamp(limit, 1, 100);
        var query = MyNotes()
            .AsNoTracking()
            .Where(n => n.RoomId == roomId && n.Status != VoiceNoteStatus.Uploading);

        if (before is not null)
        {
            query = query.Where(n => n.CreatedAt < before.Value);
        }

        var notes = await query
            .OrderByDescending(n => n.CreatedAt)
            .Take(take + 1)
            .ToListAsync(ct);

        var hasMore = notes.Count > take;
        if (hasMore)
        {
            notes.RemoveAt(notes.Count - 1);
        }
        notes.Reverse();

        var nextBefore = hasMore && notes.Count > 0 ? notes[0].CreatedAt : (DateTimeOffset?)null;

        var noteIds = notes.Select(n => n.Id).ToList();
        var heardIds = await db.VoiceNoteReads
            .AsNoTracking()
            .Where(r => r.UserId == userId && noteIds.Contains(r.NoteId))
            .Select(r => r.NoteId)
            .ToHashSetAsync(ct);

        var myRoomSet = (await db.RoomMembers
            .AsNoTracking()
            .Where(m => m.UserId == userId)
            .Select(m => m.RoomId)
            .ToListAsync(ct)).ToHashSet();

        var reactions = await db.NoteReactions
            .AsNoTracking()
            .Include(r => r.Sticker).ThenInclude(s => s.Speakers)
            .Include(r => r.Sticker).ThenInclude(s => s.SavedInRooms)
            .Where(r => noteIds.Contains(r.NoteId) && r.Sticker.Status == StickerStatus.Approved)
            .OrderBy(r => r.SlotIndex)
            .ThenBy(r => r.CreatedAt)
            .ToListAsync(ct);

        var paths = notes.Select(n => n.AudioPath)
            .Concat(reactions.Select(r => r.Sticker.AudioPath))
            .Where(p => !string.IsNullOrWhiteSpace(p))
            .Distinct()
            .ToList();

        var links = paths.Count > 0
            ? await storage.CreateLinksAsync(paths, LinkLifetime, ct)
            : new Dictionary<string, string>();

        var reactionsByNote = reactions
            .GroupBy(r => r.NoteId)
            .ToDictionary(
                g => g.Key,
                g => g.Select(r => StickersController.ToReactionDto(
                    r.Id, r.RoomId, r.SlotIndex, r.UserId, r.Sticker, links, userId, myRoomSet)).ToList());

        var items = notes
            .Select(n => ToDto(
                n, links, isHeard: n.SenderId == userId || heardIds.Contains(n.Id),
                reactionsByNote.GetValueOrDefault(n.Id) ?? []))
            .ToList();

        return new PaginatedNotesDto(items, hasMore, nextBefore);
    }

    // POST /api/rooms/{roomId}/notes: start sending a note.
    [HttpPost("rooms/{roomId:guid}/notes")]
    [EnableRateLimiting("notes")]
    public async Task<ActionResult<NoteUploadDto>> Start(Guid roomId, StartNoteRequest request, CancellationToken ct)
    {
        var userId = User.GetSupabaseUserId();
        if (!await db.RoomMembers.AnyAsync(m => m.RoomId == roomId && m.UserId == userId, ct))
        {
            return NotFound(new { message = "Room not found." });
        }

        var extension = VoiceNoteAudio.ExtensionOf(request.ContentType);
        if (extension is null)
        {
            return BadRequest(new { message = "That type of recording is not supported." });
        }
        if (request.DurationSec is not (> 0 and <= MaxDurationSec))
        {
            return BadRequest(new { message = "Voice notes can be up to 10 minutes long." });
        }
        if (request.Peaks.Length is 0 or > MaxPeaks || request.Peaks.Any(peak => peak is not (>= 0 and <= 1)))
        {
            return BadRequest(new { message = "The waveform is not valid." });
        }
        if (request.ReplyToId is not null &&
            !await db.VoiceNotes.AnyAsync(
                n => n.Id == request.ReplyToId && n.RoomId == roomId && n.Status != VoiceNoteStatus.Uploading, ct))
        {
            return BadRequest(new { message = "The voice note you are replying to is not in this room." });
        }

        var id = Guid.NewGuid();
        var note = new VoiceNote
        {
            Id = id,
            RoomId = roomId,
            SenderId = userId,
            AudioPath = $"{roomId}/{id}.{extension}",
            DurationSec = request.DurationSec,
            Peaks = request.Peaks,
            ReplyToId = request.ReplyToId,
        };
        var token = await storage.CreateUploadTokenAsync(note.AudioPath, ct);

        db.VoiceNotes.Add(note);
        await db.SaveChangesAsync(ct);
        return new NoteUploadDto(note.Id, note.AudioPath, token);
    }

    // POST /api/notes/{id}/complete: the audio is uploaded. Safe to call twice.
    [HttpPost("notes/{id:guid}/complete")]
    public async Task<ActionResult<VoiceNoteDto>> Complete(
        Guid id,
        [FromBody(EmptyBodyBehavior = EmptyBodyBehavior.Allow)] CompleteNoteRequest? request = null,
        CancellationToken ct = default)
    {
        var userId = User.GetSupabaseUserId();
        var note = await MyNotes().SingleOrDefaultAsync(n => n.Id == id && n.SenderId == userId, ct);
        if (note is null) return NotFound(new { message = "Voice note not found." });

        if (note.Status == VoiceNoteStatus.Uploading)
        {
            if (!await storage.ExistsAsync(note.AudioPath, ct))
            {
                return Conflict(new { message = "The recording has not finished uploading." });
            }
            if (request?.AudioEvents is { Count: > 0 })
            {
                note.AudioEvents = request.AudioEvents;
            }
            note.Status = VoiceNoteStatus.Pending;
            note.CreatedAt = DateTimeOffset.UtcNow;
            await db.SaveChangesAsync(ct);
            queue.Wake();
        }

        var links = await storage.CreateLinksAsync([note.AudioPath], LinkLifetime, ct);
        return ToDto(note, links, isHeard: true, reactions: []);
    }

    // POST /api/notes/{id}/heard: record that the authenticated user has heard this note (idempotent).
    [HttpPost("notes/{id:guid}/heard")]
    public async Task<IActionResult> MarkHeard(Guid id, CancellationToken ct)
    {
        var userId = User.GetSupabaseUserId();
        if (!await MyNotes().AnyAsync(n => n.Id == id && n.Status != VoiceNoteStatus.Uploading, ct))
        {
            return NotFound(new { message = "Voice note not found." });
        }

        await db.Database.ExecuteSqlAsync($"""
            insert into crib."VoiceNoteReads" ("NoteId", "UserId", "HeardAt")
            values ({id}, {userId}, now())
            on conflict do nothing
            """, ct);
        return NoContent();
    }

    // POST /api/rooms/{roomId}/notes/read: I have seen this room, up to and including this note.
    // Anything that arrived after it stays unread.
    [HttpPost("rooms/{roomId:guid}/notes/read")]
    public async Task<IActionResult> MarkRoomRead(Guid roomId, ReadNotesRequest request, CancellationToken ct)
    {
        var userId = User.GetSupabaseUserId();
        if (!await MyNotes().AnyAsync(n => n.Id == request.LastNoteId && n.RoomId == roomId, ct))
        {
            return NotFound(new { message = "Voice note not found." });
        }

        // Not cancelled if the page goes away: the notes were already on screen.
        await db.Database.ExecuteSqlAsync($"""
            insert into crib."VoiceNoteReads" ("NoteId", "UserId", "HeardAt")
            select id, {userId}, now() from crib.voice_notes
            where room_id = {roomId} and sender_id <> {userId} and status <> 'uploading'
                and created_at <= (select created_at from crib.voice_notes where id = {request.LastNoteId})
            on conflict do nothing
            """, CancellationToken.None);
        return NoContent();
    }

    // POST /api/notes/{id}/translations/{language}: translated once, then remembered.
    // "ta-IN" is Tamil in its own script. "ta-Latn-IN" is Tamil in English letters.
    [HttpPost("notes/{id:guid}/translations/{language}")]
    [EnableRateLimiting("notes")]
    public async Task<ActionResult<NoteTranslationDto>> Translate(
        Guid id, string language, [FromServices] ISarvamClient sarvam, CancellationToken ct)
    {
        var inEnglishLetters = language.Contains("-Latn-", StringComparison.Ordinal);
        var target = language.Replace("-Latn-", "-");
        if (!Languages.Contains(target) || (inEnglishLetters && target == "en-IN"))
            return BadRequest(new { message = "Choose a language." });

        var note = await MyNotes().SingleOrDefaultAsync(n => n.Id == id, ct);
        if (note is null) return NotFound(new { message = "Voice note not found." });
        if (string.IsNullOrWhiteSpace(note.Transcript))
        {
            return Conflict(new { message = "This voice note has no transcript yet." });
        }

        // Already in that language, so there is nothing to translate.
        if (note.LanguageCode == target)
            return new NoteTranslationDto(inEnglishLetters ? note.AsSpoken ?? note.Transcript : note.Transcript);
        if (note.Translations.TryGetValue(language, out var saved)) return new NoteTranslationDto(saved);

        var parts = new List<string>();
        foreach (var part in SarvamText.Split(note.Transcript))
        {
            var result = await sarvam.TranslateAsync(
                new TranslateRequest(part, note.LanguageCode, target, OutputScript: inEnglishLetters ? "roman" : null), ct);
            parts.Add(result.TranslatedText);
        }
        var text = string.Join(' ', parts);

        // Add just this language to the row. Saving the whole list could wipe one that someone else added meanwhile.
        await db.Database.ExecuteSqlAsync(
            $"update crib.voice_notes set translations = translations || jsonb_build_object({language}::text, {text}::text) where id = {id}", ct);
        return new NoteTranslationDto(text);
    }

    // Only ever start from here: it leaves out rooms the caller is not in.
    private IQueryable<VoiceNote> MyNotes()
    {
        var userId = User.GetSupabaseUserId();
        return db.VoiceNotes.Where(n => n.Room.Members.Any(m => m.UserId == userId));
    }

    private static VoiceNoteDto ToDto(
        VoiceNote note, Dictionary<string, string> links, bool isHeard, List<ReactionStickerDto> reactions) => new(
        note.Id, note.RoomId, note.SenderId, note.CreatedAt, note.DurationSec, note.Peaks,
        links.GetValueOrDefault(note.AudioPath), note.ReplyToId, note.Status,
        note.LanguageCode, note.Transcript, note.AsSpoken, note.Translations, isHeard, note.Words, reactions);
}
