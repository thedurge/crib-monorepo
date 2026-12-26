using Crib.Api.Data;
using Crib.Api.Models;
using Crib.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Supabase.AspNetCore.Authentication;

namespace Crib.Api.Controllers;

// Audio calls. Each room has one call that its members can walk in and out of.
// Each participant records their own mic track (with consent) and uploads it when leaving.
[ApiController]
[Authorize]
[Route("api")]
public class CallsController(
    CribDbContext db,
    Calls calls,
    SupabaseStorage storage,
    CallClipQueue clipQueue) : ControllerBase
{
    private const int MaxDurationSec = 3600;
    private const int MaxPeaks = 200;

    // GET /api/rooms/{roomId}/call: who is on the call right now. Empty when there is no call.
    [HttpGet("rooms/{roomId:guid}/call")]
    public async Task<ActionResult<CallDto>> GetCall(Guid roomId, CancellationToken ct)
    {
        if (await FindMeAsync(roomId, ct) is null) return NotFound(new { message = "Room not found." });

        return new CallDto(await calls.WhoIsInAsync(roomId));
    }

    // POST /api/rooms/{roomId}/call-token: what the browser needs to join the call.
    // Reuses the active CallSession for this room or starts a new one.
    [HttpPost("rooms/{roomId:guid}/call-token")]
    [EnableRateLimiting("notes")]
    public async Task<ActionResult<CallTokenDto>> CreateToken(Guid roomId, CancellationToken ct)
    {
        var me = await FindMeAsync(roomId, ct);
        if (me is null) return NotFound(new { message = "Room not found." });

        var session = await db.CallSessions
            .Where(s => s.RoomId == roomId && s.Status == CallSessionStatus.Active)
            .OrderByDescending(s => s.StartedAt)
            .FirstOrDefaultAsync(ct);

        if (session is null)
        {
            session = new CallSession { RoomId = roomId };
            db.CallSessions.Add(session);
            await db.SaveChangesAsync(ct);
        }

        var (url, token) = calls.CreatePass(roomId, me.Id, me.DisplayName);
        return new CallTokenDto(url, token, session.Id, session.StartedAt);
    }

    // POST /api/calls/{sessionId}/tracks: get a signed Supabase upload token for this participant's mic track.
    [HttpPost("calls/{sessionId:guid}/tracks")]
    [EnableRateLimiting("notes")]
    public async Task<ActionResult<TrackUploadDto>> StartTrack(
        Guid sessionId, StartTrackRequest request, CancellationToken ct)
    {
        var userId = User.GetSupabaseUserId();
        var session = await db.CallSessions
            .SingleOrDefaultAsync(s => s.Id == sessionId && s.Room.Members.Any(m => m.UserId == userId), ct);
        if (session is null) return NotFound(new { message = "Call session not found." });

        var extension = VoiceNoteAudio.ExtensionOf(request.ContentType);
        if (extension is null) return BadRequest(new { message = "That type of recording is not supported." });

        var id = Guid.NewGuid();
        var track = new CallTrack
        {
            Id = id,
            SessionId = sessionId,
            UserId = userId,
            AudioPath = $"calls/{sessionId}/{id}.{extension}",
            StartedAt = request.StartedAt,
        };
        var token = await storage.CreateUploadTokenAsync(track.AudioPath, ct);

        db.CallTracks.Add(track);
        await db.SaveChangesAsync(ct);
        return new TrackUploadDto(track.Id, track.AudioPath, token);
    }

    // POST /api/calls/{sessionId}/tracks/{trackId}/complete: mark track uploaded, save markers, and wake AI if call ended.
    [HttpPost("calls/{sessionId:guid}/tracks/{trackId:guid}/complete")]
    public async Task<IActionResult> CompleteTrack(
        Guid sessionId, Guid trackId, CompleteTrackRequest request, CancellationToken ct)
    {
        var userId = User.GetSupabaseUserId();
        var track = await db.CallTracks
            .Include(t => t.Session)
            .SingleOrDefaultAsync(t => t.Id == trackId && t.SessionId == sessionId && t.UserId == userId, ct);
        if (track is null) return NotFound(new { message = "Call track not found." });

        if (request.DurationSec is not (> 0 and <= MaxDurationSec))
            return BadRequest(new { message = "Recording length is not valid." });
        if (request.Peaks.Length is 0 or > MaxPeaks || request.Peaks.Any(p => p is not (>= 0 and <= 1)))
            return BadRequest(new { message = "The waveform is not valid." });

        if (track.Status == CallTrackStatus.Uploading)
        {
            if (!await storage.ExistsAsync(track.AudioPath, ct))
                return Conflict(new { message = "The recording has not finished uploading." });

            track.DurationSec = request.DurationSec;
            track.Peaks = request.Peaks;
            track.Status = CallTrackStatus.Uploaded;

            if (request.Markers is { Count: > 0 })
            {
                foreach (var marker in request.Markers.Take(50))
                {
                    var kind = marker.Kind is "clip_that" or "volume_spike" ? marker.Kind : "clip_that";
                    db.CallMarkers.Add(new CallMarker
                    {
                        SessionId = sessionId,
                        UserId = userId,
                        Kind = kind,
                        OffsetSec = Math.Max(0, marker.OffsetSec),
                        Intensity = marker.Intensity,
                    });
                }
            }

            if (request.EndSession && track.Session.Status == CallSessionStatus.Active)
            {
                track.Session.Status = CallSessionStatus.Processing;
                track.Session.EndedAt ??= DateTimeOffset.UtcNow;
            }
            else if (track.Session.Status == CallSessionStatus.Active)
            {
                try
                {
                    var remaining = await calls.WhoIsInAsync(track.Session.RoomId);
                    if (remaining.Count == 0)
                    {
                        track.Session.Status = CallSessionStatus.Processing;
                        track.Session.EndedAt ??= DateTimeOffset.UtcNow;
                    }
                }
                catch (CallsException) { /* Worker will check again shortly. */ }
            }

            await db.SaveChangesAsync(ct);
            clipQueue.Wake();
        }

        return Ok(new { status = track.Session.Status });
    }

    // My profile, if I am in this room.
    private Task<Profile?> FindMeAsync(Guid roomId, CancellationToken ct)
    {
        var userId = User.GetSupabaseUserId();
        return db.RoomMembers
            .Where(m => m.RoomId == roomId && m.UserId == userId)
            .Select(m => m.User)
            .SingleOrDefaultAsync(ct);
    }
}
