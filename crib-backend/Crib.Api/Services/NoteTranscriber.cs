using Crib.Api.Data;
using Crib.Api.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace Crib.Api.Services;

// Wakes the transcriber when a note arrives. The database is the real queue, so nothing is lost on a restart.
public class TranscriptQueue
{
    private readonly SemaphoreSlim _signal = new(0, 1);

    public void Wake()
    {
        try { _signal.Release(); }
        catch (SemaphoreFullException) { /* Already awake. */ }
    }

    public Task WaitAsync(TimeSpan timeout, CancellationToken ct) => _signal.WaitAsync(timeout, ct);
}

// Transcribes notes in the background, one at a time to stay light on a small server.
// Run only one copy of the API: two would transcribe the same note twice.
public class NoteTranscriber(
    IServiceScopeFactory scopes,
    TranscriptQueue queue,
    IOptions<SarvamOptions> sarvamOptions,
    ILogger<NoteTranscriber> logger) : BackgroundService
{
    private const int MaxAttempts = 3;
    // Sarvam's quick endpoint takes up to 30 seconds of audio. Longer notes go through its batch jobs.
    private const float QuickLimitSec = 28;
    private DateTimeOffset _nextCleanup = DateTimeOffset.MinValue;

    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        while (!ct.IsCancellationRequested)
        {
            var worked = false;
            try
            {
                await RemoveAbandonedUploadsAsync(ct);
                worked = await TranscribeNextAsync(ct);
            }
            catch (OperationCanceledException) when (ct.IsCancellationRequested) { return; }
            catch (Exception ex)
            {
                // For example the database is unreachable. Wait, then look again.
                logger.LogError(ex, "The transcriber hit a problem and will try again.");
            }

            try
            {
                if (!worked) await queue.WaitAsync(TimeSpan.FromMinutes(5), ct);
            }
            catch (OperationCanceledException) { return; }
        }
    }

    private async Task<bool> TranscribeNextAsync(CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var storage = scope.ServiceProvider.GetRequiredService<SupabaseStorage>();
        if (!storage.IsConfigured || string.IsNullOrWhiteSpace(sarvamOptions.Value.ApiKey))
        {
            logger.LogWarning("Transcripts are paused: SARVAM_API_KEY or Supabase:SecretKey is missing.");
            return false;
        }

        var db = scope.ServiceProvider.GetRequiredService<CribDbContext>();
        var note = await db.VoiceNotes
            .Where(n => n.Status == VoiceNoteStatus.Pending)
            .OrderBy(n => n.CreatedAt)
            .FirstOrDefaultAsync(ct);
        if (note is null) return false;

        note.Attempts++;
        try
        {
            var sarvam = scope.ServiceProvider.GetRequiredService<ISarvamClient>();
            await using var audio = await storage.DownloadAsync(note.AudioPath, ct);
            var fileName = Path.GetFileName(note.AudioPath);
            var contentType = VoiceNoteAudio.ContentTypeOf(note.AudioPath);

            // The length comes from the browser, so if the quick way fails, retry the way that takes any length.
            if (note.DurationSec <= QuickLimitSec && note.Attempts == 1)
            {
                var result = await sarvam.TranscribeAsync(audio, fileName, contentType, null, ct);
                (note.Transcript, note.LanguageCode) = (result.Transcript, result.LanguageCode);
                note.Words = result.Words.Count > 0 ? [.. result.Words] : null;
            }
            else
            {
                var result = await sarvam.TranscribeBatchAsync(
                    audio, fileName, contentType, withDiarization: false, cancellationToken: ct);
                (note.Transcript, note.LanguageCode) = (result.Transcript, result.LanguageCode);
                note.Words = result.Words.Count > 0 ? [.. result.Words] : null;
            }

            note.AsSpoken = await sarvam.RomanizeAsync(note.Transcript, note.LanguageCode, ct);
            note.Status = VoiceNoteStatus.Done;

            // Compute multilingual semantic embedding for room search (best-effort; never fail transcription).
            var embedText = RoomSearchService.BuildVoiceNoteDocument(note.Transcript, note.AsSpoken);
            if (!string.IsNullOrWhiteSpace(embedText))
            {
                try
                {
                    var vectors = await sarvam.EmbedAsync([embedText], ct);
                    if (vectors.Count > 0 && vectors[0].Length > 0) note.Embedding = vectors[0];
                }
                catch (Exception embedEx)
                {
                    logger.LogWarning(embedEx, "Embedding voice note {NoteId} failed; will backfill on search.", note.Id);
                }
            }
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested) { throw; }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Transcribing note {NoteId} failed, attempt {Attempt}.", note.Id, note.Attempts);
            if (note.Attempts >= MaxAttempts) note.Status = VoiceNoteStatus.Failed;
        }

        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            // The note was deleted while we were listening to it.
            return true;
        }

        if (note.Status == VoiceNoteStatus.Pending) await Task.Delay(TimeSpan.FromSeconds(5 * note.Attempts), ct);
        return true;
    }

    // Someone closed the tab halfway through sending. Upload links last 2 hours, so after a day it is not coming.
    private async Task RemoveAbandonedUploadsAsync(CancellationToken ct)
    {
        if (DateTimeOffset.UtcNow < _nextCleanup) return;

        await using var scope = scopes.CreateAsyncScope();
        var storage = scope.ServiceProvider.GetRequiredService<SupabaseStorage>();
        if (!storage.IsConfigured) return;

        var db = scope.ServiceProvider.GetRequiredService<CribDbContext>();
        var cutoff = DateTimeOffset.UtcNow.AddDays(-1);
        var abandoned = await db.VoiceNotes
            .Where(n => n.Status == VoiceNoteStatus.Uploading && n.CreatedAt < cutoff)
            .OrderBy(n => n.CreatedAt)
            .Take(100)
            .ToListAsync(ct);
        if (abandoned.Count > 0)
        {
            await storage.DeleteAsync([.. abandoned.Select(n => n.AudioPath)], ct);
            db.VoiceNotes.RemoveRange(abandoned);
            await db.SaveChangesAsync(ct);
        }
        _nextCleanup = DateTimeOffset.UtcNow.AddHours(1);
    }
}
