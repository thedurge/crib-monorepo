
using Crib.Api.Models;
using Crib.Api.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;

namespace Crib.Api.Controllers;

[ApiController]
[Route("api/ai")]
public class AiController : ControllerBase
{
    private readonly ISarvamClient _sarvam;
    private readonly FeedRankerService _ranker;
    private readonly SarvamOptions _options;

    public AiController(
        ISarvamClient sarvam,
        FeedRankerService ranker,
        IOptions<SarvamOptions> options)
    {
        _sarvam = sarvam;
        _ranker = ranker;
        _options = options.Value;
    }

    // 1. Health Check
    [HttpGet("health")]
    public IActionResult Health()
    {
        return Ok(new
        {
            status = "ok",
            sarvamConfigured = !string.IsNullOrWhiteSpace(_options.ApiKey),
            models = new
            {
                stt = _options.SttModel,
                translate = _options.TranslateModel,
                translateFallback = _options.TranslateFallbackModel,
                llm = _options.LlmModel,
                prism = _options.PrismModel
            }
        });
    }

    // 2. Speech-to-Text
    [HttpPost("transcribe")]
    [Consumes("multipart/form-data")]
    public async Task<IActionResult> Transcribe(
        [FromForm] AudioUploadRequest request,
        CancellationToken ct)
    {
        if (request.File == null || request.File.Length == 0)
            return BadRequest(new { error = "Missing or empty 'file' upload." });

        await using var stream = request.File.OpenReadStream();

        var result = await _sarvam.TranscribeAsync(
            stream,
            request.File.FileName,
            request.File.ContentType,
            request.LanguageCode,
            ct);

        return Ok(result);
    }

    // 3. Batch Speech-to-Text with diarization
    [HttpPost("transcribe/batch")]
    [Consumes("multipart/form-data")]
    public async Task<IActionResult> TranscribeBatch(
        [FromForm] BatchAudioUploadRequest request,
        CancellationToken ct)
    {
        if (request.File == null || request.File.Length == 0)
            return BadRequest(new { error = "Missing or empty 'file' upload." });

        await using var stream = request.File.OpenReadStream();

        var result = await _sarvam.TranscribeBatchAsync(
            stream,
            request.File.FileName,
            request.File.ContentType,
            request.LanguageCode,
            withDiarization: true,
            request.NumSpeakers,
            ct);

        return Ok(result);
    }

    // 4. Session Processing Pipeline
    [HttpPost("session/process")]
    [Consumes("multipart/form-data")]
    public async Task<IActionResult> ProcessSession(
        [FromForm] SessionProcessRequest request,
        CancellationToken ct)
    {
        if (request.File == null || request.File.Length == 0)
            return BadRequest(new { error = "Missing or empty 'file' upload." });

        await using var stream = request.File.OpenReadStream();

        var batch = await _sarvam.TranscribeBatchAsync(
            stream,
            request.File.FileName,
            request.File.ContentType,
            request.LanguageCode,
            withDiarization: true,
            null,
            ct);

        // Detect overlapping speech
        var overlaps = new List<CandidateMoment>();

        for (var i = 1; i < batch.Segments.Count; i++)
        {
            var prev = batch.Segments[i - 1];
            var curr = batch.Segments[i];

            if (curr.Start < prev.End &&
                !string.Equals(
                    prev.SpeakerId,
                    curr.SpeakerId,
                    StringComparison.OrdinalIgnoreCase))
            {
                overlaps.Add(new CandidateMoment(
                    "overlap",
                    curr.Start,
                    Math.Min(prev.End, curr.End),
                    null,
                    0.85));
            }
        }

        var clips = await _sarvam.SelectClipsAsync(
            new ClipSelectionRequest(
                batch.JobId,
                batch.Segments,
                overlaps,
                request.MaxClips),
            ct);

        return Ok(new
        {
            jobId = batch.JobId,
            languageCode = batch.LanguageCode,
            segmentCount = batch.Segments.Count,
            detectedOverlapCount = overlaps.Count,
            clips = clips.Clips
        });
    }

    // 5. Translation
    [HttpPost("translate")]
    public async Task<IActionResult> Translate(
        [FromBody] TranslateRequest request,
        CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(request.Text) ||
            string.IsNullOrWhiteSpace(request.TargetLanguageCode))
        {
            return BadRequest(new
            {
                error = "Both 'text' and 'targetLanguageCode' are required."
            });
        }

        var result = await _sarvam.TranslateAsync(request, ct);

        return Ok(result);
    }

    // 6. Voice Note AI Pipeline
    [HttpPost("voice-note")]
    [Consumes("multipart/form-data")]
    public async Task<IActionResult> VoiceNote(
        [FromForm] VoiceNoteUploadRequest request,
        CancellationToken ct)
    {
        if (request.File == null || request.File.Length == 0)
            return BadRequest(new { error = "Missing or empty 'file' upload." });

        await using var stream = request.File.OpenReadStream();

        var stt = await _sarvam.TranscribeAsync(
            stream,
            request.File.FileName,
            request.File.ContentType,
            request.SourceLanguageCode,
            ct);

        string? translatedText = null;

        var shouldTranslate =
            !string.IsNullOrWhiteSpace(request.TargetLanguageCode) &&
            !string.IsNullOrWhiteSpace(stt.Transcript) &&
            !string.Equals(
                stt.LanguageCode,
                request.TargetLanguageCode,
                StringComparison.OrdinalIgnoreCase);

        if (shouldTranslate)
        {
            var translation = await _sarvam.TranslateAsync(
                new TranslateRequest(
                    stt.Transcript,
                    stt.LanguageCode ?? request.SourceLanguageCode,
                    request.TargetLanguageCode!),
                ct);

            translatedText = translation.TranslatedText;
        }

        return Ok(new VoiceNoteAiResponse(
            RequestId: stt.RequestId,
            Transcript: stt.Transcript,
            DetectedLanguageCode: stt.LanguageCode,
            LanguageProbability: stt.LanguageProbability,
            Words: stt.Words,
            TranslatedText: translatedText,
            TargetLanguageCode: request.TargetLanguageCode
        ));
    }

    // 7. Select Clips
    [HttpPost("clips/select")]
    public async Task<IActionResult> SelectClips(
        [FromBody] ClipSelectionRequest request,
        CancellationToken ct)
    {
        if (request.TranscriptSegments == null ||
            request.TranscriptSegments.Count == 0)
        {
            return BadRequest(new
            {
                error = "'transcriptSegments' must contain at least one segment."
            });
        }

        var result = await _sarvam.SelectClipsAsync(request, ct);

        return Ok(result);
    }

    // 8. Vibe and Energy Tagging
    [HttpPost("tag")]
    public async Task<IActionResult> Tag(
        [FromBody] VibeTagRequest request,
        CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(request.Transcript))
        {
            return BadRequest(new { error = "'transcript' is required." });
        }

        var result = await _sarvam.TagVibeAsync(request, ct);

        return Ok(result);
    }

    // 9. Feed Ranking
    [HttpPost("feed/rank")]
    public IActionResult RankFeed(
        [FromBody] FeedRankRequest request)
    {
        if (request.Candidates == null)
        {
            return BadRequest(new { error = "'candidates' is required." });
        }

        var result = _ranker.Rank(request);

        return Ok(result);
    }
}
