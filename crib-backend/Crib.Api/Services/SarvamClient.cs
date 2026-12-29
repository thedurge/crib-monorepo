using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using Crib.Api.Models;
using Microsoft.Extensions.Options;

namespace Crib.Api.Services;

public sealed class SarvamClient : ISarvamClient
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web)
    {
        PropertyNameCaseInsensitive = true,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull
    };

    private readonly HttpClient _http;
    private readonly SarvamOptions _options;

    public SarvamClient(HttpClient http, IOptions<SarvamOptions> options)
    {
        _http = http;
        _options = options.Value;
    }

    public async Task<TranscribeResponse> TranscribeAsync(
        Stream audioStream,
        string fileName,
        string contentType,
        string? languageCode = null,
        CancellationToken cancellationToken = default)
    {
        EnsureApiKey();

        using var form = new MultipartFormDataContent();
        var fileContent = new StreamContent(audioStream);
        fileContent.Headers.ContentType = new MediaTypeHeaderValue(
            string.IsNullOrWhiteSpace(contentType) ? "application/octet-stream" : contentType);

        form.Add(fileContent, "file", string.IsNullOrWhiteSpace(fileName) ? "audio.webm" : fileName);
        form.Add(new StringContent(_options.SttModel), "model");
        form.Add(new StringContent(string.IsNullOrWhiteSpace(languageCode) ? "unknown" : languageCode), "language_code");
        form.Add(new StringContent("word"), "timestamp_granularity");

        using var req = new HttpRequestMessage(HttpMethod.Post, "/speech-to-text")
        {
            Content = form
        };
        req.Headers.Add("api-subscription-key", _options.ApiKey);

        using var res = await _http.SendAsync(req, cancellationToken);
        var body = await res.Content.ReadAsStringAsync(cancellationToken);

        if (!res.IsSuccessStatusCode)
        {
            throw new SarvamApiException((int)res.StatusCode, $"Sarvam STT failed ({(int)res.StatusCode}): {body}");
        }

        var raw = JsonSerializer.Deserialize<SarvamSttRawResponse>(body, JsonOptions)
                  ?? throw new SarvamApiException(502, "Empty response from Sarvam STT.");

        return new TranscribeResponse(
            RequestId: raw.RequestId,
            Transcript: raw.Transcript ?? string.Empty,
            LanguageCode: raw.LanguageCode,
            LanguageProbability: raw.LanguageProbability,
            Words: FillGaps(raw.Words ?? [])
        );
    }

    public async Task<BatchTranscribeResponse> TranscribeBatchAsync(
        Stream audioStream,
        string fileName,
        string contentType,
        string? languageCode = null,
        bool withDiarization = true,
        int? numSpeakers = null,
        CancellationToken cancellationToken = default)
    {
        EnsureApiKey();

        var safeFileName = SanitizeFileName(fileName);

        // Step 1: Initiate batch job
        // Sarvam's batch STT endpoint currently returns empty transcripts on saaras:v4; use saaras:v3 for batch jobs.
        var batchModel = string.Equals(_options.SttModel, "saaras:v4", StringComparison.OrdinalIgnoreCase)
            ? "saaras:v3"
            : _options.SttModel;

        var jobParams = new Dictionary<string, object?>
        {
            ["model"] = batchModel,
            ["mode"] = "transcribe",
            ["language_code"] = string.IsNullOrWhiteSpace(languageCode) ? "unknown" : languageCode,
            ["with_diarization"] = withDiarization,
            ["with_timestamps"] = true
        };
        if (numSpeakers is > 0 and <= 20)
        {
            jobParams["num_speakers"] = numSpeakers.Value;
        }

        using var initReq = new HttpRequestMessage(HttpMethod.Post, "/speech-to-text/job/v1")
        {
            Content = new StringContent(
                JsonSerializer.Serialize(new { job_parameters = jobParams }, JsonOptions),
                Encoding.UTF8,
                "application/json")
        };
        initReq.Headers.Add("api-subscription-key", _options.ApiKey);

        using var initRes = await _http.SendAsync(initReq, cancellationToken);
        var initBody = await initRes.Content.ReadAsStringAsync(cancellationToken);
        if (!initRes.IsSuccessStatusCode)
        {
            throw new SarvamApiException((int)initRes.StatusCode, $"Sarvam Batch Init failed ({(int)initRes.StatusCode}): {initBody}");
        }

        using var initDoc = JsonDocument.Parse(initBody);
        var jobId = initDoc.RootElement.GetProperty("job_id").GetString()
                    ?? throw new SarvamApiException(502, "Sarvam Batch Init did not return job_id.");

        // Step 2: Request pre-signed upload URL
        using var uploadUrlReq = new HttpRequestMessage(HttpMethod.Post, "/speech-to-text/job/v1/upload-files")
        {
            Content = new StringContent(
                JsonSerializer.Serialize(new { job_id = jobId, files = new[] { safeFileName } }, JsonOptions),
                Encoding.UTF8,
                "application/json")
        };
        uploadUrlReq.Headers.Add("api-subscription-key", _options.ApiKey);

        using var uploadUrlRes = await _http.SendAsync(uploadUrlReq, cancellationToken);
        var uploadUrlBody = await uploadUrlRes.Content.ReadAsStringAsync(cancellationToken);
        if (!uploadUrlRes.IsSuccessStatusCode)
        {
            throw new SarvamApiException((int)uploadUrlRes.StatusCode, $"Sarvam Batch Upload URL failed: {uploadUrlBody}");
        }

        using var uploadUrlDoc = JsonDocument.Parse(uploadUrlBody);
        var uploadUrl = uploadUrlDoc.RootElement
            .GetProperty("upload_urls")
            .GetProperty(safeFileName)
            .GetProperty("file_url")
            .GetString()
            ?? throw new SarvamApiException(502, "Sarvam Batch Upload URL missing file_url.");

        // Upload binary audio to pre-signed URL (buffer to bytes so Content-Length is sent cleanly to S3/Azure)
        using var ms = new MemoryStream();
        await audioStream.CopyToAsync(ms, cancellationToken);
        var audioBytes = ms.ToArray();

        using var uploadClient = new HttpClient { Timeout = TimeSpan.FromMinutes(5) };
        using var putReq = new HttpRequestMessage(HttpMethod.Put, uploadUrl)
        {
            Content = new ByteArrayContent(audioBytes)
        };
        var resolvedContentType = ResolveAudioContentType(contentType, safeFileName);
        putReq.Content.Headers.ContentType = new MediaTypeHeaderValue(resolvedContentType);
        if (uploadUrl.Contains("blob.core.windows.net", StringComparison.OrdinalIgnoreCase))
        {
            putReq.Headers.Add("x-ms-blob-type", "BlockBlob");
        }

        using var putRes = await uploadClient.SendAsync(putReq, cancellationToken);
        if (!putRes.IsSuccessStatusCode)
        {
            var putErr = await putRes.Content.ReadAsStringAsync(cancellationToken);
            throw new SarvamApiException((int)putRes.StatusCode, $"Sarvam Batch File PUT failed: {putErr}");
        }

        // Step 3: Start job
        using var startReq = new HttpRequestMessage(HttpMethod.Post, $"/speech-to-text/job/v1/{jobId}/start")
        {
            Content = new StringContent("{}", Encoding.UTF8, "application/json")
        };
        startReq.Headers.Add("api-subscription-key", _options.ApiKey);

        using var startRes = await _http.SendAsync(startReq, cancellationToken);
        var startBody = await startRes.Content.ReadAsStringAsync(cancellationToken);
        if (!startRes.IsSuccessStatusCode)
        {
            throw new SarvamApiException((int)startRes.StatusCode, $"Sarvam Batch Start failed: {startBody}");
        }

        // Step 4: Poll status until Completed (up to 10 minutes)
        string? outputFileName = null;
        for (var attempt = 0; attempt < 120; attempt++)
        {
            await Task.Delay(TimeSpan.FromSeconds(5), cancellationToken);

            using var statusReq = new HttpRequestMessage(HttpMethod.Get, $"/speech-to-text/job/v1/{jobId}/status");
            statusReq.Headers.Add("api-subscription-key", _options.ApiKey);

            using var statusRes = await _http.SendAsync(statusReq, cancellationToken);
            var statusBody = await statusRes.Content.ReadAsStringAsync(cancellationToken);
            if (!statusRes.IsSuccessStatusCode)
            {
                throw new SarvamApiException((int)statusRes.StatusCode, $"Sarvam Batch Status failed: {statusBody}");
            }

            using var statusDoc = JsonDocument.Parse(statusBody);
            var state = statusDoc.RootElement.TryGetProperty("job_state", out var stateEl)
                ? stateEl.GetString()
                : null;

            if (string.Equals(state, "Completed", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(state, "PartiallyCompleted", StringComparison.OrdinalIgnoreCase))
            {
                if (statusDoc.RootElement.TryGetProperty("job_details", out var detailsEl) &&
                    detailsEl.ValueKind == JsonValueKind.Array &&
                    detailsEl.GetArrayLength() > 0)
                {
                    var first = detailsEl[0];
                    if (first.TryGetProperty("outputs", out var outputsEl) &&
                        outputsEl.ValueKind == JsonValueKind.Array &&
                        outputsEl.GetArrayLength() > 0 &&
                        outputsEl[0].TryGetProperty("file_name", out var fnEl))
                    {
                        outputFileName = fnEl.GetString();
                    }
                }
                outputFileName ??= $"{safeFileName}.json";
                break;
            }

            if (string.Equals(state, "Failed", StringComparison.OrdinalIgnoreCase))
            {
                throw new SarvamApiException(502, $"Sarvam Batch Job failed: {statusBody}");
            }
        }

        if (outputFileName is null)
        {
            throw new SarvamApiException(504, $"Sarvam Batch Job {jobId} timed out.");
        }

        // Step 5: Get download URL & fetch JSON output
        using var dlUrlReq = new HttpRequestMessage(HttpMethod.Post, "/speech-to-text/job/v1/download-files")
        {
            Content = new StringContent(
                JsonSerializer.Serialize(new { job_id = jobId, files = new[] { outputFileName } }, JsonOptions),
                Encoding.UTF8,
                "application/json")
        };
        dlUrlReq.Headers.Add("api-subscription-key", _options.ApiKey);

        using var dlUrlRes = await _http.SendAsync(dlUrlReq, cancellationToken);
        var dlUrlBody = await dlUrlRes.Content.ReadAsStringAsync(cancellationToken);
        if (!dlUrlRes.IsSuccessStatusCode)
        {
            throw new SarvamApiException((int)dlUrlRes.StatusCode, $"Sarvam Batch Download URL failed: {dlUrlBody}");
        }

        using var dlUrlDoc = JsonDocument.Parse(dlUrlBody);
        var downloadUrl = dlUrlDoc.RootElement
            .GetProperty("download_urls")
            .GetProperty(outputFileName)
            .GetProperty("file_url")
            .GetString()
            ?? throw new SarvamApiException(502, "Sarvam Batch Download URL missing file_url.");

        var outputJson = await uploadClient.GetStringAsync(downloadUrl, cancellationToken);
        return ParseBatchOutput(jobId, outputJson);
    }

    private static BatchTranscribeResponse ParseBatchOutput(string jobId, string outputJson)
    {
        using var doc = JsonDocument.Parse(outputJson);
        var root = doc.RootElement;

        var transcript = root.TryGetProperty("transcript", out var trEl) ? trEl.GetString() ?? string.Empty : string.Empty;
        var lang = root.TryGetProperty("language_code", out var langEl) ? langEl.GetString() : null;

        var segments = new List<TranscriptSegment>();
        if (root.TryGetProperty("diarized_transcript", out var diarEl) &&
            diarEl.ValueKind == JsonValueKind.Object &&
            diarEl.TryGetProperty("entries", out var entriesEl) &&
            entriesEl.ValueKind == JsonValueKind.Array)
        {
            foreach (var entry in entriesEl.EnumerateArray())
            {
                var speaker = entry.TryGetProperty("speaker_id", out var spEl) ? spEl.GetString() ?? "speaker_0" : "speaker_0";
                var text = entry.TryGetProperty("transcript", out var txEl) ? txEl.GetString() ?? string.Empty : string.Empty;
                var start = entry.TryGetProperty("start_time_seconds", out var stEl) ? stEl.GetDouble() : 0.0;
                var end = entry.TryGetProperty("end_time_seconds", out var enEl) ? enEl.GetDouble() : start;
                if (!string.IsNullOrWhiteSpace(text))
                {
                    segments.Add(new TranscriptSegment(speaker, speaker, text, start, end));
                }
            }
        }

        return new BatchTranscribeResponse(jobId, transcript, lang, segments, FillGaps(ReadBatchWords(root)));
    }

    // Newer models time each word, or whole phrases ("segments"). Older ones, like the saaras:v3 we use for
    // batches, answer with "timestamps": three lists side by side, where a "word" is really a phrase.
    private static List<RawWord> ReadBatchWords(JsonElement root)
    {
        foreach (var name in new[] { "words", "segments" })
        {
            if (root.TryGetProperty(name, out var list) && list.ValueKind == JsonValueKind.Array && list.GetArrayLength() > 0)
            {
                return list.Deserialize<List<RawWord>>(JsonOptions) ?? [];
            }
        }

        if (!root.TryGetProperty("timestamps", out var old) || old.ValueKind != JsonValueKind.Object) return [];
        var phrases = old.Deserialize<RawTimestamps>(JsonOptions);
        if (phrases?.Words is null || phrases.Starts?.Count != phrases.Words.Count || phrases.Ends?.Count != phrases.Words.Count) return [];
        return [.. phrases.Words.Select((text, i) => new RawWord(text, phrases.Starts[i], phrases.Ends[i]))];
    }

    // Sarvam leaves out the time of a word it cannot place. Fit those between their neighbours.
    private static List<WordTimestamp> FillGaps(List<RawWord> words)
    {
        var filled = new List<WordTimestamp>();
        if (!words.Any(w => w.Start is not null)) return filled;

        for (var i = 0; i < words.Count; i++)
        {
            if (string.IsNullOrWhiteSpace(words[i].Text)) continue;
            var next = words.Skip(i + 1).FirstOrDefault(w => w.Start is not null)?.Start;
            // Nothing before it: say it takes a moment, rather than lighting it up through any silence at the start.
            var before = filled.Count > 0 ? filled[^1].End : Math.Max(0, (next ?? 0) - 0.3);
            var start = words[i].Start ?? Math.Min(before, next ?? before);
            var end = Math.Max(start, words[i].End ?? next ?? start);
            filled.Add(new WordTimestamp(words[i].Text!, start, end));
        }
        return filled;
    }

    private sealed class RawTimestamps
    {
        [JsonPropertyName("words")] public List<string>? Words { get; set; }
        [JsonPropertyName("start_time_seconds")] public List<double?>? Starts { get; set; }
        [JsonPropertyName("end_time_seconds")] public List<double?>? Ends { get; set; }
    }

    private static string ResolveAudioContentType(string? contentType, string fileName)
    {
        if (!string.IsNullOrWhiteSpace(contentType) &&
            !string.Equals(contentType, "application/octet-stream", StringComparison.OrdinalIgnoreCase))
        {
            return contentType;
        }
        return Path.GetExtension(fileName).ToLowerInvariant() switch
        {
            ".wav" => "audio/wav",
            ".webm" => "audio/webm",
            ".ogg" => "audio/ogg",
            ".m4a" or ".mp4" => "audio/mp4",
            ".flac" => "audio/flac",
            _ => "audio/mpeg",
        };
    }

    private static string SanitizeFileName(string fileName)
    {
        var ext = Path.GetExtension(fileName);
        if (string.IsNullOrWhiteSpace(ext))
        {
            ext = ".mp3";
        }
        return $"audio_{Guid.NewGuid():N}{ext.ToLowerInvariant()}";
    }

    public async Task<TranslateResponse> TranslateAsync(
        TranslateRequest request,
        CancellationToken cancellationToken = default)
    {
        EnsureApiKey();

        // Mayura sounds the way people talk, so use it whenever it knows both languages.
        // Sarvam Translate knows the rest, but only does formal, and cannot write in English letters.
        var useMayura = SarvamLanguages.MayuraCanTranslate(request.SourceLanguageCode, request.TargetLanguageCode);
        var mode = string.IsNullOrWhiteSpace(request.Mode) ? "modern-colloquial" : request.Mode;

        var payload = new
        {
            input = request.Text,
            source_language_code = string.IsNullOrWhiteSpace(request.SourceLanguageCode) ? "auto" : request.SourceLanguageCode,
            target_language_code = request.TargetLanguageCode,
            model = useMayura ? _options.TranslateModel : _options.TranslateFallbackModel,
            mode = useMayura ? mode : "formal",
            numerals_format = "international",
            output_script = useMayura ? request.OutputScript : null
        };

        using var req = new HttpRequestMessage(HttpMethod.Post, "/translate")
        {
            Content = new StringContent(JsonSerializer.Serialize(payload, JsonOptions), Encoding.UTF8, "application/json")
        };
        req.Headers.Add("api-subscription-key", _options.ApiKey);

        using var res = await _http.SendAsync(req, cancellationToken);
        var body = await res.Content.ReadAsStringAsync(cancellationToken);

        if (!res.IsSuccessStatusCode)
        {
            throw new SarvamApiException((int)res.StatusCode, $"Sarvam Translate failed ({(int)res.StatusCode}): {body}");
        }

        var raw = JsonSerializer.Deserialize<SarvamTranslateRawResponse>(body, JsonOptions)
                  ?? throw new SarvamApiException(502, "Empty response from Sarvam Translate.");

        var translated = raw.TranslatedText ?? string.Empty;
        if (!useMayura && request.OutputScript == "roman")
            translated = await RomanizeAsync(translated, request.TargetLanguageCode, cancellationToken);

        return new TranslateResponse(
            RequestId: raw.RequestId,
            TranslatedText: translated,
            SourceLanguageCode: raw.SourceLanguageCode ?? request.SourceLanguageCode,
            TargetLanguageCode: request.TargetLanguageCode
        );
    }

    public async Task<string> RomanizeAsync(
        string text,
        string? languageCode,
        CancellationToken cancellationToken = default)
    {
        // Already in English letters, or nothing was said.
        if (languageCode == "en-IN" || string.IsNullOrWhiteSpace(text)) return text;
        // Sarvam cannot write this language in English letters, so keep its own script.
        if (!string.IsNullOrWhiteSpace(languageCode) && !SarvamLanguages.HasEnglishLetters(languageCode)) return text;
        EnsureApiKey();

        var parts = new List<string>();
        foreach (var part in SarvamText.Split(text))
        {
            var payload = new
            {
                input = part,
                source_language_code = string.IsNullOrWhiteSpace(languageCode) ? "auto" : languageCode,
                target_language_code = "en-IN"
            };
            using var req = new HttpRequestMessage(HttpMethod.Post, "/transliterate")
            {
                Content = new StringContent(JsonSerializer.Serialize(payload, JsonOptions), Encoding.UTF8, "application/json")
            };
            req.Headers.Add("api-subscription-key", _options.ApiKey);

            using var res = await _http.SendAsync(req, cancellationToken);
            var body = await res.Content.ReadAsStringAsync(cancellationToken);
            if (!res.IsSuccessStatusCode)
            {
                throw new SarvamApiException((int)res.StatusCode, $"Sarvam Transliterate failed ({(int)res.StatusCode}): {body}");
            }

            using var doc = JsonDocument.Parse(body);
            parts.Add(doc.RootElement.GetProperty("transliterated_text").GetString() ?? string.Empty);
        }
        return string.Join(' ', parts);
    }

    public async Task<ClipSelectionResponse> SelectClipsAsync(
        ClipSelectionRequest request,
        CancellationToken cancellationToken = default)
    {
        EnsureApiKey();

        var maxClips = Math.Clamp(request.MaxClips, 1, 5);

        var systemPrompt = """
            You are a background highlight editor for Crib, a private voice app for close friends and family.
            Pick the best short audio clips from a live voice hangout transcript and candidate moment signals.
            Rules:
            - Never invent dialogue or speakers. Only use timestamps and speakerIds from the transcript.
            - Signal meanings:
              * "clip_that": a user tapped "Clip that!" RIGHT AFTER something funny or memorable happened — look at the 8 to 35 seconds LEADING UP TO that timestamp.
              * "laughter_spike" / "volume_spike": high-energy reaction window.
              * "overlap": multiple friends talking/laughing over each other.
            - Snap start and end times cleanly to natural sentence/thought boundaries from the transcript segments.
            - Return between 1 and maxClips clips (fewer than maxClips is totally fine if the conversation is short or has only 1 clear highlight).
            - Include every speakerId who speaks between start and end.
            - Keep every "title" ultra-short (max 5 words / 32 characters), playful, no quotes, and no trailing punctuation.
            - Be concise and decisive. Respond with STRICT JSON ONLY (no markdown, no explanation):
              {"clips":[{"title":"short playful title","reason":"one-sentence reason","start":0.0,"end":0.0,"speakerIds":["id1"],"highlightType":"clip_that|laughter|overlap|moment","score":0.9}]}
            """;

        var userPayload = new
        {
            maxClips,
            transcriptSegments = request.TranscriptSegments,
            candidateMoments = request.CandidateMoments ?? []
        };

        var payload = new
        {
            model = _options.LlmModel,
            temperature = 0.2,
            max_tokens = 2048,
            reasoning_effort = (string?)null,
            messages = new object[]
            {
                new { role = "system", content = systemPrompt },
                new { role = "user", content = JsonSerializer.Serialize(userPayload, JsonOptions) }
            }
        };

        // Preserve explicit "reasoning_effort": null so sarvam-105b responds directly without burning reasoning tokens
        var chatJsonOptions = new JsonSerializerOptions(JsonSerializerDefaults.Web);

        using var req = new HttpRequestMessage(HttpMethod.Post, "/v1/chat/completions")
        {
            Content = new StringContent(JsonSerializer.Serialize(payload, chatJsonOptions), Encoding.UTF8, "application/json")
        };
        req.Headers.Add("api-subscription-key", _options.ApiKey);

        using var res = await _http.SendAsync(req, cancellationToken);
        var body = await res.Content.ReadAsStringAsync(cancellationToken);

        if (!res.IsSuccessStatusCode)
        {
            throw new SarvamApiException((int)res.StatusCode, $"Sarvam LLM failed ({(int)res.StatusCode}): {body}");
        }

        var raw = JsonSerializer.Deserialize<SarvamChatRawResponse>(body, JsonOptions);
        var content = raw?.Choices?.FirstOrDefault()?.Message?.Content?.Trim();

        if (string.IsNullOrWhiteSpace(content))
        {
            throw new SarvamApiException(502, "Sarvam LLM returned an empty completion.");
        }

        var cleanedJson = StripCodeFences(content);
        var parsed = JsonSerializer.Deserialize<ClipSelectionLlmEnvelope>(cleanedJson, JsonOptions);

        var normalizedClips = (parsed?.Clips ?? [])
            .Select(c => c with
            {
                Title = SanitizeClipTitle(c.Title),
                SpeakerIds = c.SpeakerIds.Distinct(StringComparer.OrdinalIgnoreCase).ToList()
            })
            .ToList();

        return new ClipSelectionResponse(
            SessionId: request.SessionId,
            Clips: normalizedClips
        );
    }

    public async Task<VibeTagResponse> TagVibeAsync(
        VibeTagRequest request,
        CancellationToken cancellationToken = default)
    {
        EnsureApiKey();

        var payload = new
        {
            model = _options.PrismModel,
            state = $"[{request.ContextType ?? "voice_note"}] {request.Transcript}",
            questions = new Dictionary<string, object>
            {
                ["vibe"] = new
                {
                    type = "choice",
                    instructions = "Pick the best vibe for this voice note or clip from close friends or family.",
                    criteria = new Dictionary<string, string>
                    {
                        ["funny"] = "Jokes, teasing, or laughter",
                        ["warm"] = "Affectionate, supportive, or heartfelt",
                        ["plans"] = "Coordinating meetups, food, or trips",
                        ["story"] = "Sharing an anecdote or life update",
                        ["chaotic"] = "High-energy banter, drama, or gossip",
                        ["nostalgic"] = "Reminiscing about past memories",
                        ["chill"] = "Casual everyday check-in"
                    }
                },
                ["topic"] = new
                {
                    type = "choice",
                    instructions = "Pick the main topic of this voice note or clip.",
                    criteria = new Dictionary<string, string>
                    {
                        ["plans"] = "Hangouts, dinner, or scheduling",
                        ["gossip"] = "Friend drama, teasing, or banter",
                        ["family"] = "Family updates or check-ins",
                        ["trip"] = "Travel, trips, or outings",
                        ["celebration"] = "Birthdays, parties, or milestones",
                        ["everyday"] = "General daily life chat"
                    }
                },
                ["energy"] = new
                {
                    type = "score",
                    instructions = "Rate the conversational energy and excitement.",
                    criteria = new[] { "very_low", "low", "medium", "high", "very_high" }
                },
                ["highlight_worthy"] = new
                {
                    type = "noul",
                    instructions = "Is this moment memorable or funny enough to resurface in a highlights feed?"
                }
            }
        };

        using var req = new HttpRequestMessage(HttpMethod.Post, "/v2/systemone")
        {
            Content = new StringContent(JsonSerializer.Serialize(payload, JsonOptions), Encoding.UTF8, "application/json")
        };
        req.Headers.Add("api-subscription-key", _options.ApiKey);

        using var res = await _http.SendAsync(req, cancellationToken);
        var body = await res.Content.ReadAsStringAsync(cancellationToken);

        if (!res.IsSuccessStatusCode)
        {
            throw new SarvamApiException((int)res.StatusCode, $"Sarvam Prism failed ({(int)res.StatusCode}): {body}");
        }

        using var doc = JsonDocument.Parse(body);
        var root = doc.RootElement;
        var answers = root.GetProperty("answers");

        var vibeEl = answers.GetProperty("vibe");
        var vibe = vibeEl.GetProperty("choice").GetString() ?? "chill";
        var vibeConfidence = vibeEl.TryGetProperty("confidence", out var vc) ? Math.Round(vc.GetDouble(), 3) : 0.0;

        var topic = answers.GetProperty("topic").GetProperty("choice").GetString() ?? "everyday";

        // Prism score is on 0..4 for 5 criteria -> normalize to 0..1
        var rawEnergy = answers.GetProperty("energy").GetProperty("score").GetDouble();
        var energyScore = Math.Round(Math.Clamp(rawEnergy / 4.0, 0.0, 1.0), 3);

        var highlightWorthy = Math.Round(
            Math.Clamp(answers.GetProperty("highlight_worthy").GetProperty("noul").GetDouble(), 0.0, 1.0),
            3);

        return new VibeTagResponse(
            Model: root.TryGetProperty("model", out var m) ? m.GetString() ?? _options.PrismModel : _options.PrismModel,
            Vibe: vibe,
            VibeConfidence: vibeConfidence,
            Topic: topic,
            EnergyScore: energyScore,
            HighlightWorthy: highlightWorthy
        );
    }

    private void EnsureApiKey()
    {
        if (string.IsNullOrWhiteSpace(_options.ApiKey))
        {
            throw new InvalidOperationException(
                "SARVAM_API_KEY is not configured. Paste your key in the repo root .env file.");
        }
    }

    private static string StripCodeFences(string content)
    {
        var trimmed = content.Trim();
        if (!trimmed.StartsWith("```", StringComparison.Ordinal))
        {
            return trimmed;
        }

        var firstNewLine = trimmed.IndexOf('\n');
        if (firstNewLine >= 0)
        {
            trimmed = trimmed[(firstNewLine + 1)..];
        }

        var lastFence = trimmed.LastIndexOf("```", StringComparison.Ordinal);
        if (lastFence >= 0)
        {
            trimmed = trimmed[..lastFence];
        }

        return trimmed.Trim();
    }

    private static string SanitizeClipTitle(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return "Moment from your call";

        var cleaned = raw.Trim().Trim('"', '\'', '“', '”', '‘', '’');
        cleaned = string.Join(' ', cleaned.Split([' ', '\t', '\r', '\n'], StringSplitOptions.RemoveEmptyEntries));
        cleaned = cleaned.TrimEnd('.', '!', '?', ',', ';', ':', '-', '—');

        var words = cleaned.Split(' ', StringSplitOptions.RemoveEmptyEntries);
        if (words.Length > 5)
        {
            cleaned = string.Join(' ', words.Take(5));
        }

        const int maxLen = 32;
        if (cleaned.Length > maxLen)
        {
            cleaned = cleaned[..maxLen].TrimEnd();
            var lastSpace = cleaned.LastIndexOf(' ');
            if (lastSpace > maxLen / 2)
            {
                cleaned = cleaned[..lastSpace];
            }
        }

        cleaned = cleaned.Trim().TrimEnd('.', '!', '?', ',', ';', ':', '-', '—');
        return string.IsNullOrWhiteSpace(cleaned) ? "Moment from your call" : cleaned;
    }

    private sealed class SarvamSttRawResponse
    {
        [JsonPropertyName("request_id")] public string? RequestId { get; set; }
        [JsonPropertyName("transcript")] public string? Transcript { get; set; }
        [JsonPropertyName("language_code")] public string? LanguageCode { get; set; }
        [JsonPropertyName("language_probability")] public double? LanguageProbability { get; set; }
        [JsonPropertyName("words")] public List<RawWord>? Words { get; set; }
    }

    private sealed record RawWord(string? Text, double? Start, double? End);

    private sealed class SarvamTranslateRawResponse
    {
        [JsonPropertyName("request_id")] public string? RequestId { get; set; }
        [JsonPropertyName("translated_text")] public string? TranslatedText { get; set; }
        [JsonPropertyName("source_language_code")] public string? SourceLanguageCode { get; set; }
    }

    private sealed class SarvamChatRawResponse
    {
        [JsonPropertyName("choices")] public List<Choice>? Choices { get; set; }

        public sealed class Choice
        {
            [JsonPropertyName("message")] public Message? Message { get; set; }
        }

        public sealed class Message
        {
            [JsonPropertyName("content")] public string? Content { get; set; }
        }
    }

    public async Task<IReadOnlyList<float[]>> EmbedAsync(
        IReadOnlyList<string> inputs,
        CancellationToken cancellationToken = default)
    {
        EnsureApiKey();
        if (inputs.Count == 0) return [];

        using var req = new HttpRequestMessage(HttpMethod.Post, "/v2/embeddings")
        {
            Content = new StringContent(
                JsonSerializer.Serialize(new
                {
                    model = _options.EmbeddingModel,
                    input = inputs
                }, JsonOptions),
                Encoding.UTF8,
                "application/json")
        };
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _options.ApiKey);

        using var res = await _http.SendAsync(req, cancellationToken);
        var body = await res.Content.ReadAsStringAsync(cancellationToken);

        if (!res.IsSuccessStatusCode)
        {
            throw new SarvamApiException((int)res.StatusCode, $"Sarvam Embeddings failed ({(int)res.StatusCode}): {body}");
        }

        var raw = JsonSerializer.Deserialize<SarvamEmbeddingsRawResponse>(body, JsonOptions)
                  ?? throw new SarvamApiException(502, "Empty response from Sarvam Embeddings.");

        var ordered = (raw.Data ?? [])
            .OrderBy(d => d.Index)
            .Select(d => d.Embedding ?? [])
            .ToList();

        if (ordered.Count != inputs.Count)
        {
            throw new SarvamApiException(502, $"Sarvam Embeddings returned {ordered.Count} vectors for {inputs.Count} inputs.");
        }

        return ordered;
    }

    private sealed class SarvamEmbeddingsRawResponse
    {
        [JsonPropertyName("data")] public List<EmbeddingItem>? Data { get; set; }

        public sealed class EmbeddingItem
        {
            [JsonPropertyName("index")] public int Index { get; set; }
            [JsonPropertyName("embedding")] public float[]? Embedding { get; set; }
        }
    }

    private sealed class ClipSelectionLlmEnvelope
    {
        [JsonPropertyName("clips")] public List<SelectedClip>? Clips { get; set; }
    }

    public async Task<List<StickerCandidateVerdict>> JudgeStickerCandidatesAsync(
        List<StickerCandidateInput> candidates,
        CancellationToken cancellationToken = default)
    {
        if (candidates.Count == 0 || string.IsNullOrWhiteSpace(_options.ApiKey))
        {
            return [];
        }

        var systemPrompt = """
            You are a voice sticker curator for Crib, a private voice app for close friends and family.
            You are given repeated phrases spoken by one person across multiple voice notes, along with how often other people responded right after.
            Decide which phrases have real character / personality, are fun repeatable catchphrases or inside jokes, and often elicit a response from friends.
            Reject generic filler ("I don't know", "let me check", "one second", "what are you doing").
            For each candidate, always echo back its exact input "id" (e.g. "c0") and "phraseKey".
            For each approved phrase, write a short, punchy displayText (max 40 characters, no surrounding quotes).
            Respond with STRICT JSON ONLY (no markdown, no explanation):
            {"verdicts":[{"id":"c0","phraseKey":"exact input phraseKey","isStickerWorthy":true,"displayText":"Short Punchy Text","reason":"brief reason"}]}
            """;

        var payload = new
        {
            model = _options.LlmModel,
            temperature = 0.2,
            max_tokens = 1536,
            reasoning_effort = (string?)null,
            messages = new object[]
            {
                new { role = "system", content = systemPrompt },
                new { role = "user", content = JsonSerializer.Serialize(new { candidates }, JsonOptions) }
            }
        };

        var chatJsonOptions = new JsonSerializerOptions(JsonSerializerDefaults.Web);
        using var req = new HttpRequestMessage(HttpMethod.Post, "/v1/chat/completions")
        {
            Content = new StringContent(JsonSerializer.Serialize(payload, chatJsonOptions), Encoding.UTF8, "application/json")
        };
        req.Headers.Add("api-subscription-key", _options.ApiKey);

        using var res = await _http.SendAsync(req, cancellationToken);
        var body = await res.Content.ReadAsStringAsync(cancellationToken);
        if (!res.IsSuccessStatusCode)
        {
            throw new SarvamApiException((int)res.StatusCode, $"Sarvam LLM sticker judge failed ({(int)res.StatusCode}): {body}");
        }

        var raw = JsonSerializer.Deserialize<SarvamChatRawResponse>(body, JsonOptions);
        var content = raw?.Choices?.FirstOrDefault()?.Message?.Content?.Trim();
        if (string.IsNullOrWhiteSpace(content)) return [];

        var cleaned = StripCodeFences(content);
        var parsed = JsonSerializer.Deserialize<StickerJudgeLlmEnvelope>(cleaned, JsonOptions);
        return (parsed?.Verdicts ?? [])
            .Where(v => !string.IsNullOrWhiteSpace(v.Id) || !string.IsNullOrWhiteSpace(v.PhraseKey) || !string.IsNullOrWhiteSpace(v.DisplayText))
            .Select(v => v with
            {
                PhraseKey = v.PhraseKey ?? string.Empty,
                DisplayText = SanitizeStickerDisplayText(v.DisplayText, v.PhraseKey ?? string.Empty)
            })
            .ToList();
    }

    public async Task<bool> IsSemanticallySimilarStickerAsync(
        string candidatePhrase,
        string candidateType,
        List<ExistingStickerSummary> existing,
        CancellationToken cancellationToken = default)
    {
        if (existing.Count == 0) return false;

        var sameType = existing
            .Where(e => string.Equals(e.Type, candidateType, StringComparison.OrdinalIgnoreCase))
            .ToList();
        if (sameType.Count == 0) return false;

        var normalizedCandidate = PhraseNormalizer.Normalize(candidatePhrase);
        if (sameType.Any(e => string.Equals(PhraseNormalizer.Normalize(e.PhraseKey), normalizedCandidate, StringComparison.Ordinal)))
        {
            return true;
        }

        if (string.IsNullOrWhiteSpace(_options.ApiKey))
        {
            return IsDeterministicallySimilar(normalizedCandidate, sameType);
        }

        try
        {
            var systemPrompt = """
                You deduplicate voice stickers for a friend group.
                Given a candidate sticker phrase and a list of existing stickers (including pending, approved, and rejected ones) for the same speaker and room, decide whether the candidate is semantically the same catchphrase, near-duplicate, or minor spelling/transliteration variant of ANY existing sticker.
                Respond with STRICT JSON ONLY (no markdown, no explanation):
                {"isSimilar":true}
                """;

            var userPayload = new
            {
                candidatePhrase,
                candidateType,
                existing = sameType.Select(e => new { e.PhraseKey, e.DisplayText, e.Status })
            };

            var payload = new
            {
                model = _options.LlmModel,
                temperature = 0.0,
                max_tokens = 128,
                reasoning_effort = (string?)null,
                messages = new object[]
                {
                    new { role = "system", content = systemPrompt },
                    new { role = "user", content = JsonSerializer.Serialize(userPayload, JsonOptions) }
                }
            };

            var chatJsonOptions = new JsonSerializerOptions(JsonSerializerDefaults.Web);
            using var req = new HttpRequestMessage(HttpMethod.Post, "/v1/chat/completions")
            {
                Content = new StringContent(JsonSerializer.Serialize(payload, chatJsonOptions), Encoding.UTF8, "application/json")
            };
            req.Headers.Add("api-subscription-key", _options.ApiKey);

            using var res = await _http.SendAsync(req, cancellationToken);
            var body = await res.Content.ReadAsStringAsync(cancellationToken);
            if (!res.IsSuccessStatusCode)
            {
                return IsDeterministicallySimilar(normalizedCandidate, sameType);
            }

            var raw = JsonSerializer.Deserialize<SarvamChatRawResponse>(body, JsonOptions);
            var content = raw?.Choices?.FirstOrDefault()?.Message?.Content?.Trim();
            if (string.IsNullOrWhiteSpace(content))
            {
                return IsDeterministicallySimilar(normalizedCandidate, sameType);
            }

            var cleaned = StripCodeFences(content);
            var parsed = JsonSerializer.Deserialize<StickerSimilarityLlmEnvelope>(cleaned, JsonOptions);
            return parsed?.IsSimilar ?? IsDeterministicallySimilar(normalizedCandidate, sameType);
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
            throw;
        }
        catch
        {
            return IsDeterministicallySimilar(normalizedCandidate, sameType);
        }
    }

    private static bool IsDeterministicallySimilar(string normalizedCandidate, List<ExistingStickerSummary> sameType)
    {
        foreach (var item in sameType)
        {
            if (PhraseNormalizer.JaccardSimilarity(normalizedCandidate, item.PhraseKey) >= 0.70 ||
                PhraseNormalizer.JaccardSimilarity(normalizedCandidate, item.DisplayText) >= 0.70)
            {
                return true;
            }
        }
        return false;
    }

    private static string SanitizeStickerDisplayText(string? raw, string fallback)
    {
        var text = string.IsNullOrWhiteSpace(raw) ? fallback : raw.Trim().Trim('"', '\'', '“', '”', '‘', '’');
        text = string.Join(' ', text.Split([' ', '\t', '\r', '\n'], StringSplitOptions.RemoveEmptyEntries));
        if (text.Length > 120) text = text[..120].TrimEnd();
        return string.IsNullOrWhiteSpace(text) ? fallback : text;
    }

    private sealed class StickerJudgeLlmEnvelope
    {
        [JsonPropertyName("verdicts")] public List<StickerCandidateVerdict>? Verdicts { get; set; }
    }

    private sealed class StickerSimilarityLlmEnvelope
    {
        [JsonPropertyName("isSimilar")] public bool IsSimilar { get; set; }
    }
}

public sealed class SarvamApiException(int statusCode, string message) : Exception(message)
{
    public int StatusCode { get; } = statusCode;
}