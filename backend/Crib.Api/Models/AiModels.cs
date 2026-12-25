using System.Text.Json.Serialization;

namespace Crib.Api.Models;

public sealed record WordTimestamp(
    [property: JsonPropertyName("text")] string Text,
    [property: JsonPropertyName("start")] double Start,
    [property: JsonPropertyName("end")] double End
);

public sealed record TranscribeResponse(
    string? RequestId,
    string Transcript,
    string? LanguageCode,
    double? LanguageProbability,
    IReadOnlyList<WordTimestamp> Words
);

public sealed record BatchTranscribeResponse(
    string JobId,
    string Transcript,
    string? LanguageCode,
    IReadOnlyList<TranscriptSegment> Segments,
    IReadOnlyList<WordTimestamp> Words
);

public sealed record TranslateRequest(
    string Text,
    string? SourceLanguageCode,
    string TargetLanguageCode,
    string? Mode = "modern-colloquial"
);

public sealed record TranslateResponse(
    string? RequestId,
    string TranslatedText,
    string? SourceLanguageCode,
    string TargetLanguageCode
);

public sealed record VoiceNoteAiResponse(
    string? RequestId,
    string Transcript,
    string? DetectedLanguageCode,
    double? LanguageProbability,
    IReadOnlyList<WordTimestamp> Words,
    string? TranslatedText,
    string? TargetLanguageCode
);

public sealed record TranscriptSegment(
    string SpeakerId,
    string SpeakerName,
    string Text,
    double Start,
    double End
);

public sealed record CandidateMoment(
    string Type,          // "clip_that", "laughter_spike", "volume_spike", "overlap"
    double Timestamp,
    double? EndTimestamp = null,
    string? TriggeredBy = null,
    double? Intensity = null
);

public sealed record ClipSelectionRequest(
    string? SessionId,
    IReadOnlyList<TranscriptSegment> TranscriptSegments,
    IReadOnlyList<CandidateMoment>? CandidateMoments = null,
    int MaxClips = 3
);

public sealed record SelectedClip(
    [property: JsonPropertyName("title")] string Title,
    [property: JsonPropertyName("reason")] string Reason,
    [property: JsonPropertyName("start")] double Start,
    [property: JsonPropertyName("end")] double End,
    [property: JsonPropertyName("speakerIds")] IReadOnlyList<string> SpeakerIds,
    [property: JsonPropertyName("highlightType")] string HighlightType,
    [property: JsonPropertyName("score")] double Score
);

public sealed record ClipSelectionResponse(
    string? SessionId,
    IReadOnlyList<SelectedClip> Clips
);

public sealed record VibeTagRequest(
    string Transcript,
    string? ContextType = "voice_note" // "voice_note" or "clip"
);

public sealed record VibeTagResponse(
    [property: JsonPropertyName("vibe")] string Vibe,
    [property: JsonPropertyName("topics")] IReadOnlyList<string> Topics,
    [property: JsonPropertyName("energyScore")] double EnergyScore,
    [property: JsonPropertyName("hook")] string Hook
);

public sealed record FeedCandidateItem(
    string Id,
    string Type, // "voice_note" or "clip"
    string RoomId,
    IReadOnlyList<string> SpeakerIds,
    DateTimeOffset CreatedAt,
    bool IsHeard,
    double? HighlightScore = null,
    double? EnergyScore = null,
    string? Vibe = null,
    string? Title = null,
    string? TranscriptPreview = null
);

public sealed record FeedRankRequest(
    string UserId,
    IReadOnlyList<FeedCandidateItem> Candidates,
    Dictionary<string, double>? RoomAffinities = null,
    Dictionary<string, double>? SpeakerAffinities = null,
    int MaxItems = 8,
    int MemorySlots = 2,
    DateTimeOffset? Now = null
);

public sealed record RankedFeedItem(
    FeedCandidateItem Item,
    string SlotType, // "on_this_day", "highlight_clip", "unheard_note", "catchup"
    double Score,
    string Reason
);

public sealed record FeedRankResponse(
    string UserId,
    IReadOnlyList<RankedFeedItem> Items,
    int TotalCandidates,
    bool IsFinite,
    string EndMessage
);
