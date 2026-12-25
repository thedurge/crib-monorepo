namespace Crib.Api.Models;

// DTOs are the shapes the API sends to and receives from the React app.
// They are separate from the database entities on purpose.

public record ProfileDto(Guid Id, string DisplayName, string PreferredLang);
public record UpdateProfileRequest(string DisplayName, string PreferredLang);

public record RoomSummaryDto(Guid Id, string Name, int MemberCount, DateTimeOffset CreatedAt);
public record MemberDto(Guid UserId, string DisplayName, string PreferredLang);
public record RoomDetailDto(Guid Id, string Name, DateTimeOffset CreatedAt, List<MemberDto> Members);
public record CreateRoomRequest(string Name);

public record InviteDto(string Code, DateTimeOffset ExpiresAt);

public record StartNoteRequest(string ContentType, float DurationSec, float[] Peaks, Guid? ReplyToId);
public record NoteUploadDto(Guid Id, string Path, string Token);
public record NoteTranslationDto(string Text);
public record VoiceNoteDto(
    Guid Id, Guid RoomId, Guid SenderId, DateTimeOffset CreatedAt, float DurationSec, float[] Peaks,
    string? AudioUrl, Guid? ReplyToId, string Status,
    string? LanguageCode, string? AsSpoken, Dictionary<string, string> Translations);
