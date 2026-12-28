using Crib.Api.Data;

namespace Crib.Api.Models;

// DTOs are the shapes the API sends to and receives from the React app.
// They are separate from the database entities on purpose.

public record ProfileDto(
    Guid Id, string DisplayName, string PreferredLang, string? TranscriptLang, BubbleStyle? Bubble, string? PhotoUrl);
// Leave TranscriptLang out to keep it as it is.
public record UpdateProfileRequest(string DisplayName, string PreferredLang, string? TranscriptLang = null);
public record PhotoDto(string? PhotoUrl);

public record RoomSummaryDto(Guid Id, string Name, int MemberCount, DateTimeOffset CreatedAt);
public record MemberDto(
    Guid UserId, string DisplayName, string PreferredLang, BubbleStyle? Bubble, string? PhotoUrl);
public record RoomDetailDto(
    Guid Id, string Name, DateTimeOffset CreatedAt, string? PhotoUrl, List<MemberDto> Members);
public record CreateRoomRequest(string Name);

public record InviteDto(string Code, DateTimeOffset ExpiresAt);

public record CallDto(List<Guid> People);
public record CallTokenDto(string Url, string Token, Guid SessionId, DateTimeOffset StartedAt);

public record StartTrackRequest(string ContentType, DateTimeOffset StartedAt);
public record TrackUploadDto(Guid Id, string Path, string Token);
public record CallMarkerInput(string Kind, double OffsetSec, double? Intensity = null);
public record CompleteTrackRequest(float DurationSec, float[] Peaks, List<CallMarkerInput>? Markers = null, bool EndSession = false);

public record CallClipSegmentDto(
    Guid Id, Guid SenderId, string? AudioUrl, double StartSec, double EndSec,
    float DurationSec, float[] Peaks, string? LanguageCode, string? AsSpoken,
    Dictionary<string, string>? Translations = null);
public record CallClipDto(
    Guid Id, Guid SessionId, Guid RoomId, string Title, string Reason, string Vibe,
    string HighlightType, double Score, double StartSec, double EndSec,
    Guid[] SpeakerIds, DateTimeOffset CreatedAt, List<CallClipSegmentDto> Segments,
    List<Guid> SavedToRoomIds,
    List<ReactionStickerDto>? Reactions = null);

public record StartNoteRequest(string ContentType, float DurationSec, float[] Peaks, Guid? ReplyToId);
public record CompleteNoteRequest(List<AudioEvent>? AudioEvents = null);
public record ReadNotesRequest(Guid LastNoteId);
public record NoteUploadDto(Guid Id, string Path, string Token);
public record NoteTranslationDto(string Text);
public record VoiceNoteDto(
    Guid Id, Guid RoomId, Guid SenderId, DateTimeOffset CreatedAt, float DurationSec, float[] Peaks,
    string? AudioUrl, Guid? ReplyToId, string Status,
    string? LanguageCode, string? Transcript, string? AsSpoken, Dictionary<string, string> Translations,
    bool IsHeard,
    List<WordTimestamp>? Words = null,
    List<ReactionStickerDto>? Reactions = null);
public record PaginatedNotesDto(List<VoiceNoteDto> Items, bool HasMore, DateTimeOffset? NextBefore);

public record StickerDto(
    Guid Id,
    Guid SourceRoomId,
    string PhraseKey,
    string DisplayText,
    string Type,
    string Status,
    string? AudioUrl,
    double StartSec,
    double EndSec,
    float DurationSec,
    string? AccentColor,
    List<Guid> SpeakerIds,
    List<Guid> SavedToRoomIds,
    bool CanRejectOrDelete,
    DateTimeOffset CreatedAt,
    DateTimeOffset? ApprovedAt);

public record ReactionStickerDto(
    Guid Id,
    Guid StickerId,
    Guid RoomId,
    int SlotIndex,
    bool IsMine,
    bool CanSave,
    string DisplayText,
    string Type,
    List<Guid> SpeakerIds,
    string? AudioUrl,
    double StartSec,
    double EndSec,
    float DurationSec,
    string? AccentColor);

public record UpsertReactionRequest(Guid StickerId, Guid RoomId, string? Side = null);
