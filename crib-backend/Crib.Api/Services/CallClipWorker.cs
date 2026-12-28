using System.Text.Json;
using Crib.Api.Data;
using Crib.Api.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace Crib.Api.Services;

// Wakes the call clip worker when a call finishes or a track is uploaded.
public class CallClipQueue
{
    private readonly SemaphoreSlim _signal = new(0, 1);

    public void Wake()
    {
        try { _signal.Release(); }
        catch (SemaphoreFullException) { /* Already awake. */ }
    }

    public Task WaitAsync(TimeSpan timeout, CancellationToken ct) => _signal.WaitAsync(timeout, ct);
}

// Transcribes each participant's call track, aligns them on the session timeline, detects overlaps,
// combines with "clip_that" & "volume_spike" markers, and asks Sarvam LLM to pick the best clips.
public class CallClipWorker(
    IServiceScopeFactory scopes,
    CallClipQueue queue,
    IOptions<SarvamOptions> sarvamOptions,
    ILogger<CallClipWorker> logger) : BackgroundService
{
    private const int MaxAttempts = 3;
    private const float QuickLimitSec = 28;

    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        while (!ct.IsCancellationRequested)
        {
            var worked = false;
            try
            {
                await PromoteEndedSessionsAsync(ct);
                worked = await ProcessNextSessionAsync(ct);
            }
            catch (OperationCanceledException) when (ct.IsCancellationRequested) { return; }
            catch (Exception ex)
            {
                logger.LogError(ex, "CallClipWorker hit a problem and will try again.");
            }

            try
            {
                if (!worked) await queue.WaitAsync(TimeSpan.FromSeconds(20), ct);
            }
            catch (OperationCanceledException) { return; }
        }
    }

    // If everyone left a call (or closed their tabs) and tracks were uploaded, move it to Processing.
    private async Task PromoteEndedSessionsAsync(CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<CribDbContext>();
        var calls = scope.ServiceProvider.GetRequiredService<Calls>();

        var cutoff = DateTimeOffset.UtcNow.AddSeconds(-15);
        var active = await db.CallSessions
            .Where(s => s.Status == CallSessionStatus.Active
                        && s.Tracks.Any(t => t.Status == CallTrackStatus.Uploaded)
                        && s.StartedAt < cutoff)
            .ToListAsync(ct);

        foreach (var session in active)
        {
            try
            {
                var people = await calls.WhoIsInAsync(session.RoomId);
                if (people.Count == 0)
                {
                    session.Status = CallSessionStatus.Processing;
                    session.EndedAt ??= DateTimeOffset.UtcNow;
                }
            }
            catch (CallsException)
            {
                // LiveKit unreachable; skip until next tick.
            }
        }

        if (active.Count > 0) await db.SaveChangesAsync(ct);
    }

    private async Task<bool> ProcessNextSessionAsync(CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var storage = scope.ServiceProvider.GetRequiredService<SupabaseStorage>();
        if (!storage.IsConfigured || string.IsNullOrWhiteSpace(sarvamOptions.Value.ApiKey))
        {
            return false;
        }

        var db = scope.ServiceProvider.GetRequiredService<CribDbContext>();
        var session = await db.CallSessions
            .Include(s => s.Room).ThenInclude(r => r.Members)
            .Include(s => s.Tracks).ThenInclude(t => t.User)
            .Include(s => s.Markers)
            .Where(s => s.Status == CallSessionStatus.Processing)
            .OrderBy(s => s.StartedAt)
            .FirstOrDefaultAsync(ct);

        if (session is null) return false;

        session.Attempts++;
        try
        {
            var sarvam = scope.ServiceProvider.GetRequiredService<ISarvamClient>();
            var uploadedTracks = session.Tracks
                .Where(t => t.Status is CallTrackStatus.Uploaded or CallTrackStatus.Transcribed)
                .ToList();

            if (uploadedTracks.Count == 0)
            {
                session.Status = CallSessionStatus.Done;
                await db.SaveChangesAsync(ct);
                return true;
            }

            // 1. Each track is a mixed recording of the call (local mic + remote participants).
            // Pick the longest uploaded track so we don't duplicate clips when multiple people upload.
            var primaryTrack = uploadedTracks.OrderByDescending(t => t.DurationSec).First();
            if (primaryTrack.Status != CallTrackStatus.Transcribed)
            {
                await TranscribeMixedTrackAsync(sarvam, storage, session, primaryTrack, ct);
            }

            var allSegments = !string.IsNullOrWhiteSpace(primaryTrack.SegmentsJson)
                ? JsonSerializer.Deserialize<List<TranscriptSegment>>(primaryTrack.SegmentsJson, JsonSerializerOptions.Web) ?? []
                : [];
            allSegments = [.. allSegments.OrderBy(s => s.Start)];

            if (allSegments.Count == 0)
            {
                session.Status = CallSessionStatus.Done;
                await db.SaveChangesAsync(ct);
                return true;
            }

            // 2. Build candidate moments: "clip_that" + "volume_spike" markers + cross-speaker overlaps.
            var candidates = session.Markers.Select(m => new CandidateMoment(
                Type: m.Kind,
                Timestamp: m.OffsetSec,
                EndTimestamp: null,
                TriggeredBy: m.UserId.ToString(),
                Intensity: m.Intensity ?? (m.Kind == "clip_that" ? 1.0 : 0.75)
            )).ToList();

            for (var i = 1; i < allSegments.Count; i++)
            {
                var prev = allSegments[i - 1];
                var curr = allSegments[i];
                if (curr.Start < prev.End && !string.Equals(prev.SpeakerId, curr.SpeakerId, StringComparison.OrdinalIgnoreCase))
                {
                    candidates.Add(new CandidateMoment("overlap", curr.Start, Math.Min(prev.End, curr.End), null, 0.85));
                }
            }

            // 3. Always run the AI clip selector on the full call (with "clip_that" markers prioritized).
            var maxClips = Math.Clamp(Math.Max(3, session.Markers.Count(m => m.Kind == "clip_that") + 2), 1, 6);
            var selection = await sarvam.SelectClipsAsync(
                new ClipSelectionRequest(session.Id.ToString(), allSegments, candidates, maxClips), ct);

            // 4. Persist each selected clip using the mixed track's exact [start, end] slices.
            foreach (var picked in selection.Clips)
            {
                var clipStart = Math.Max(0, picked.Start);
                var clipEnd = Math.Max(clipStart + 1, picked.End);

                var matchingSegs = allSegments
                    .Where(s => s.End > clipStart && s.Start < clipEnd)
                    .OrderBy(s => s.Start)
                    .ToList();

                var clipSegments = new List<CallClipSegment>();
                var speakerIds = new HashSet<Guid>();

                foreach (var seg in matchingSegs)
                {
                    var speakerId = Guid.TryParse(seg.SpeakerId, out var parsed) ? parsed : primaryTrack.UserId;
                    var localStart = Math.Clamp(Math.Max(seg.Start, clipStart), 0, primaryTrack.DurationSec);
                    var localEnd = Math.Max(localStart + 0.5, Math.Min(Math.Min(seg.End, clipEnd), primaryTrack.DurationSec));
                    var text = TextBetween(seg, localStart, localEnd);
                    if (text.Length == 0) continue;
                    var segDur = (float)Math.Max(0.5, localEnd - localStart);

                    speakerIds.Add(speakerId);
                    clipSegments.Add(new CallClipSegment(
                        Id: Guid.NewGuid(),
                        TrackId: primaryTrack.Id,
                        SenderId: speakerId,
                        AudioPath: primaryTrack.AudioPath,
                        StartSec: localStart,
                        EndSec: localEnd,
                        DurationSec: segDur,
                        Peaks: SlicePeaks(primaryTrack.Peaks, primaryTrack.DurationSec, localStart, localEnd),
                        LanguageCode: primaryTrack.LanguageCode,
                        AsSpoken: text));
                }

                if (clipSegments.Count == 0)
                {
                    var localStart = Math.Clamp(clipStart, 0, Math.Max(0, primaryTrack.DurationSec - 1));
                    var localEnd = Math.Clamp(clipEnd, localStart + 1, primaryTrack.DurationSec);
                    speakerIds.Add(primaryTrack.UserId);
                    clipSegments.Add(new CallClipSegment(
                        Id: Guid.NewGuid(),
                        TrackId: primaryTrack.Id,
                        SenderId: primaryTrack.UserId,
                        AudioPath: primaryTrack.AudioPath,
                        StartSec: localStart,
                        EndSec: localEnd,
                        DurationSec: (float)Math.Max(1, localEnd - localStart),
                        Peaks: SlicePeaks(primaryTrack.Peaks, primaryTrack.DurationSec, localStart, localEnd),
                        LanguageCode: primaryTrack.LanguageCode,
                        AsSpoken: TextBetween(
                            new TranscriptSegment("", "", primaryTrack.AsSpoken ?? "", 0, primaryTrack.DurationSec), localStart, localEnd)));
                }

                // Ensure all session participants who uploaded tracks can also delete the clip.
                foreach (var t in uploadedTracks) speakerIds.Add(t.UserId);

                var clip = new CallClip
                {
                    SessionId = session.Id,
                    RoomId = session.RoomId,
                    Title = string.IsNullOrWhiteSpace(picked.Title) ? "Moment from your call" : picked.Title.Trim(),
                    Reason = string.IsNullOrWhiteSpace(picked.Reason) ? "From a live call" : picked.Reason.Trim(),
                    Vibe = string.IsNullOrWhiteSpace(picked.HighlightType) ? "highlight" : picked.HighlightType.Trim(),
                    HighlightType = string.IsNullOrWhiteSpace(picked.HighlightType) ? "highlight" : picked.HighlightType.Trim(),
                    Score = picked.Score,
                    StartSec = clipStart,
                    EndSec = clipEnd,
                    SpeakerIds = [.. speakerIds],
                    Segments = clipSegments,
                };

                var clipDoc = RoomSearchService.BuildClipDocument(clip);
                if (!string.IsNullOrWhiteSpace(clipDoc))
                {
                    try
                    {
                        var vectors = await sarvam.EmbedAsync([clipDoc], ct);
                        if (vectors.Count > 0 && vectors[0].Length > 0) clip.Embedding = vectors[0];
                    }
                    catch (Exception embedEx)
                    {
                        logger.LogWarning(embedEx, "Embedding call clip for session {SessionId} failed; will backfill on search.", session.Id);
                    }
                }

                db.CallClips.Add(clip);
            }

            session.Status = CallSessionStatus.Done;
            session.Error = null;
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested) { throw; }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Processing call session {SessionId} failed, attempt {Attempt}.", session.Id, session.Attempts);
            session.Error = ex.Message;
            if (session.Attempts >= MaxAttempts) session.Status = CallSessionStatus.Failed;
        }

        await db.SaveChangesAsync(ct);
        return true;
    }

    private async Task TranscribeMixedTrackAsync(
        ISarvamClient sarvam, SupabaseStorage storage, CallSession session, CallTrack track, CancellationToken ct)
    {
        await using var audio = await storage.DownloadAsync(track.AudioPath, ct);
        var fileName = Path.GetFileName(track.AudioPath);
        var contentType = VoiceNoteAudio.ContentTypeOf(track.AudioPath);

        // Build ordered list of real user IDs in this call/room to map diarized speaker labels ("0", "1", ...).
        var knownUsers = session.Tracks.Select(t => t.UserId)
            .Concat(session.Room.Members.Select(m => m.UserId))
            .Distinct()
            .ToList();
        var speakerMap = new Dictionary<string, Guid>(StringComparer.OrdinalIgnoreCase);

        Guid MapSpeaker(string rawSpeaker)
        {
            if (speakerMap.TryGetValue(rawSpeaker, out var mapped)) return mapped;
            var picked = knownUsers.Count > 0 ? knownUsers[speakerMap.Count % knownUsers.Count] : track.UserId;
            speakerMap[rawSpeaker] = picked;
            return picked;
        }

        var result = await sarvam.TranscribeBatchAsync(audio, fileName, contentType, withDiarization: true, cancellationToken: ct);
        track.Transcript = result.Transcript;
        track.LanguageCode = result.LanguageCode;
        track.AsSpoken = await sarvam.RomanizeAsync(result.Transcript, result.LanguageCode, ct);

        List<TranscriptSegment> segments = [];
        if (result.Segments.Count > 0)
        {
            foreach (var seg in result.Segments)
            {
                var roman = await sarvam.RomanizeAsync(seg.Text, result.LanguageCode, ct);
                if (!string.IsNullOrWhiteSpace(roman))
                {
                    var mappedId = MapSpeaker(seg.SpeakerId).ToString();
                    segments.Add(new TranscriptSegment(mappedId, mappedId, roman, seg.Start, Math.Max(seg.Start + 0.5, seg.End)));
                }
            }
        }
        else if (!string.IsNullOrWhiteSpace(track.AsSpoken))
        {
            var id = track.UserId.ToString();
            segments.Add(new TranscriptSegment(id, id, track.AsSpoken, 0, track.DurationSec));
        }

        track.SegmentsJson = JsonSerializer.Serialize(segments, JsonSerializerOptions.Web);
        track.Status = CallTrackStatus.Transcribed;
    }

    // A clip can start or stop halfway through what someone says. Keep only the words that are in it.
    private static string TextBetween(TranscriptSegment seg, double start, double end)
    {
        var length = seg.End - seg.Start;
        if (length <= 0 || (start <= seg.Start && end >= seg.End)) return seg.Text;

        var words = seg.Text.Split(' ', StringSplitOptions.RemoveEmptyEntries);
        // Longer words take longer to say.
        double total = words.Sum(w => w.Length + 1), said = 0;
        var kept = new List<string>();
        foreach (var word in words)
        {
            var middle = seg.Start + (said + (word.Length + 1) / 2.0) / total * length;
            if (middle >= start && middle <= end) kept.Add(word);
            said += word.Length + 1;
        }
        return string.Join(' ', kept);
    }

    private static float[] SlicePeaks(float[] peaks, float durationSec, double startSec, double endSec)
    {
        if (peaks.Length == 0 || durationSec <= 0) return [0.3f, 0.5f, 0.4f, 0.6f, 0.3f];
        var startIdx = Math.Clamp((int)Math.Floor((startSec / durationSec) * peaks.Length), 0, peaks.Length - 1);
        var endIdx = Math.Clamp((int)Math.Ceiling((endSec / durationSec) * peaks.Length), startIdx + 1, peaks.Length);
        var slice = peaks[startIdx..endIdx];
        return slice.Length > 0 ? slice : [0.4f, 0.5f, 0.4f];
    }
}
