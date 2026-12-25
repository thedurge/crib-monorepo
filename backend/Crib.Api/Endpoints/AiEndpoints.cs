using Crib.Api.Models;
using Crib.Api.Options;
using Crib.Api.Services;
using Microsoft.Extensions.Options;

namespace Crib.Api.Endpoints;

public static class AiEndpoints
{
    public static IEndpointRouteBuilder MapAiEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/ai").WithTags("AI");

        group.MapGet("/health", (IOptions<SarvamOptions> options) =>
        {
            var opts = options.Value;
            return Results.Ok(new
            {
                status = "ok",
                sarvamConfigured = !string.IsNullOrWhiteSpace(opts.ApiKey),
                models = new
                {
                    stt = opts.SttModel,
                    translate = opts.TranslateModel,
                    llm = opts.LlmModel,
                    prism = opts.PrismModel
                }
            });
        });

        // 1. Speech-to-Text with word-level timestamps (<= 30s audio)
        group.MapPost("/transcribe", async (
            HttpRequest httpRequest,
            ISarvamClient sarvam,
            CancellationToken ct) =>
        {
            if (!httpRequest.HasFormContentType)
            {
                return Results.BadRequest(new { error = "Expected multipart/form-data with an audio 'file' field." });
            }

            var form = await httpRequest.ReadFormAsync(ct);
            var file = form.Files.GetFile("file");
            if (file is null || file.Length == 0)
            {
                return Results.BadRequest(new { error = "Missing or empty 'file' upload." });
            }

            var languageCode = form["languageCode"].FirstOrDefault();

            await using var stream = file.OpenReadStream();
            var result = await sarvam.TranscribeAsync(stream, file.FileName, file.ContentType, languageCode, ct);
            return Results.Ok(result);
        }).DisableAntiforgery();

        // 1b. Batch Speech-to-Text with speaker diarization (long audio > 30s, up to 2 hours)
        group.MapPost("/transcribe/batch", async (
            HttpRequest httpRequest,
            ISarvamClient sarvam,
            CancellationToken ct) =>
        {
            if (!httpRequest.HasFormContentType)
            {
                return Results.BadRequest(new { error = "Expected multipart/form-data with an audio 'file' field." });
            }

            var form = await httpRequest.ReadFormAsync(ct);
            var file = form.Files.GetFile("file");
            if (file is null || file.Length == 0)
            {
                return Results.BadRequest(new { error = "Missing or empty 'file' upload." });
            }

            var languageCode = form["languageCode"].FirstOrDefault();
            int? numSpeakers = int.TryParse(form["numSpeakers"].FirstOrDefault(), out var ns) ? ns : null;

            await using var stream = file.OpenReadStream();
            var result = await sarvam.TranscribeBatchAsync(stream, file.FileName, file.ContentType, languageCode, withDiarization: true, numSpeakers, ct);
            return Results.Ok(result);
        }).DisableAntiforgery();

        // 1c. End-to-end Live Session AI pipeline: Batch STT (diarized) -> Clip Selection -> Vibe Tagging
        group.MapPost("/session/process", async (
            HttpRequest httpRequest,
            ISarvamClient sarvam,
            CancellationToken ct) =>
        {
            if (!httpRequest.HasFormContentType)
            {
                return Results.BadRequest(new { error = "Expected multipart/form-data with an audio 'file' field." });
            }

            var form = await httpRequest.ReadFormAsync(ct);
            var file = form.Files.GetFile("file");
            if (file is null || file.Length == 0)
            {
                return Results.BadRequest(new { error = "Missing or empty 'file' upload." });
            }

            var languageCode = form["languageCode"].FirstOrDefault();
            var maxClips = int.TryParse(form["maxClips"].FirstOrDefault(), out var mc) ? mc : 3;

            await using var stream = file.OpenReadStream();
            var batch = await sarvam.TranscribeBatchAsync(stream, file.FileName, file.ContentType, languageCode, withDiarization: true, null, ct);

            // Detect overlapping speech windows automatically from diarized segments
            var overlaps = new List<CandidateMoment>();
            for (var i = 1; i < batch.Segments.Count; i++)
            {
                var prev = batch.Segments[i - 1];
                var curr = batch.Segments[i];
                if (curr.Start < prev.End && !string.Equals(prev.SpeakerId, curr.SpeakerId, StringComparison.OrdinalIgnoreCase))
                {
                    overlaps.Add(new CandidateMoment("overlap", curr.Start, Math.Min(prev.End, curr.End), null, 0.85));
                }
            }

            var clips = await sarvam.SelectClipsAsync(
                new ClipSelectionRequest(batch.JobId, batch.Segments, overlaps, maxClips),
                ct);

            return Results.Ok(new
            {
                jobId = batch.JobId,
                languageCode = batch.LanguageCode,
                segmentCount = batch.Segments.Count,
                detectedOverlapCount = overlaps.Count,
                clips = clips.Clips
            });
        }).DisableAntiforgery();

        // 2. Conversational translation (Mayura v1)
        group.MapPost("/translate", async (
            TranslateRequest request,
            ISarvamClient sarvam,
            CancellationToken ct) =>
        {
            if (string.IsNullOrWhiteSpace(request.Text) || string.IsNullOrWhiteSpace(request.TargetLanguageCode))
            {
                return Results.BadRequest(new { error = "Both 'text' and 'targetLanguageCode' are required." });
            }

            var result = await sarvam.TranslateAsync(request, ct);
            return Results.Ok(result);
        });

        // 3. End-to-end Voice Note AI pipeline: STT (word timestamps) + optional translation
        group.MapPost("/voice-note", async (
            HttpRequest httpRequest,
            ISarvamClient sarvam,
            CancellationToken ct) =>
        {
            if (!httpRequest.HasFormContentType)
            {
                return Results.BadRequest(new { error = "Expected multipart/form-data with an audio 'file' field." });
            }

            var form = await httpRequest.ReadFormAsync(ct);
            var file = form.Files.GetFile("file");
            if (file is null || file.Length == 0)
            {
                return Results.BadRequest(new { error = "Missing or empty 'file' upload." });
            }

            var sourceLanguageCode = form["sourceLanguageCode"].FirstOrDefault();
            var targetLanguageCode = form["targetLanguageCode"].FirstOrDefault();

            await using var stream = file.OpenReadStream();
            var stt = await sarvam.TranscribeAsync(stream, file.FileName, file.ContentType, sourceLanguageCode, ct);

            string? translatedText = null;
            var shouldTranslate =
                !string.IsNullOrWhiteSpace(targetLanguageCode) &&
                !string.IsNullOrWhiteSpace(stt.Transcript) &&
                !string.Equals(stt.LanguageCode, targetLanguageCode, StringComparison.OrdinalIgnoreCase);

            if (shouldTranslate)
            {
                var translation = await sarvam.TranslateAsync(
                    new TranslateRequest(stt.Transcript, stt.LanguageCode ?? sourceLanguageCode, targetLanguageCode!),
                    ct);
                translatedText = translation.TranslatedText;
            }

            return Results.Ok(new VoiceNoteAiResponse(
                RequestId: stt.RequestId,
                Transcript: stt.Transcript,
                DetectedLanguageCode: stt.LanguageCode,
                LanguageProbability: stt.LanguageProbability,
                Words: stt.Words,
                TranslatedText: translatedText,
                TargetLanguageCode: targetLanguageCode
            ));
        }).DisableAntiforgery();

        // 4. Live session highlight & clean boundary selection (Sarvam 105B)
        group.MapPost("/clips/select", async (
            ClipSelectionRequest request,
            ISarvamClient sarvam,
            CancellationToken ct) =>
        {
            if (request.TranscriptSegments is null || request.TranscriptSegments.Count == 0)
            {
                return Results.BadRequest(new { error = "'transcriptSegments' must contain at least one segment." });
            }

            var result = await sarvam.SelectClipsAsync(request, ct);
            return Results.Ok(result);
        });

        // 5. Ingest-time vibe & energy tagging (Sarvam 105B)
        group.MapPost("/tag", async (
            VibeTagRequest request,
            ISarvamClient sarvam,
            CancellationToken ct) =>
        {
            if (string.IsNullOrWhiteSpace(request.Transcript))
            {
                return Results.BadRequest(new { error = "'transcript' is required." });
            }

            var result = await sarvam.TagVibeAsync(request, ct);
            return Results.Ok(result);
        });

        // 6. Finite Feed recommendation ranker (clips, unheard notes, "on this day" memories)
        group.MapPost("/feed/rank", (
            FeedRankRequest request,
            FeedRankerService ranker) =>
        {
            if (request.Candidates is null)
            {
                return Results.BadRequest(new { error = "'candidates' is required." });
            }

            return Results.Ok(ranker.Rank(request));
        });

        return app;
    }
}
