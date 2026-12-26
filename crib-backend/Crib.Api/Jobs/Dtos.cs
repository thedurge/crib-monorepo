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
public record CallTokenDto(string Url, string Token);

public record StartNoteRequest(string ContentType, float DurationSec, float[] Peaks, Guid? ReplyToId);
public record NoteUploadDto(Guid Id, string Path, string Token);
public record NoteTranslationDto(string Text);
public record VoiceNoteDto(
    Guid Id, Guid RoomId, Guid SenderId, DateTimeOffset CreatedAt, float DurationSec, float[] Peaks,
    string? AudioUrl, Guid? ReplyToId, string Status,
    string? LanguageCode, string? Transcript, string? AsSpoken, Dictionary<string, string> Translations);
