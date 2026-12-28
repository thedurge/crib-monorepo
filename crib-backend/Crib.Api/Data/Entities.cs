using Crib.Api.Models;

namespace Crib.Api.Data;

// One row per person. The Id is the same id Supabase Auth gave the user.
public class Profile
{
    public Guid Id { get; set; }
    public string DisplayName { get; set; } = "";
    public string PreferredLang { get; set; } = "en-IN";
    // What they last picked for reading transcripts. Null until they pick. Can be "as-spoken" or "ta-Latn-IN" too.
    public string? TranscriptLang { get; set; }
    // How their speech bubble looks to everyone. Null means the app picks a colour for them.
    public BubbleStyle? Bubble { get; set; }
    // Where their picture is in the "pictures" bucket.
    public string? PhotoPath { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}

public record BubbleStyle(string Fill, string Ink, string Font, string Pattern);

// A room is one circle: family, college friends, and so on.
public class Room
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string Name { get; set; } = "";
    public Guid CreatedBy { get; set; }
    public string? PhotoPath { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public List<RoomMember> Members { get; set; } = [];
}

// Links a person to a room. One row means "this user is in this room".
public class RoomMember
{
    public Guid RoomId { get; set; }
    public Guid UserId { get; set; }
    public DateTimeOffset JoinedAt { get; set; } = DateTimeOffset.UtcNow;
    public Room Room { get; set; } = null!;
    public Profile User { get; set; } = null!;
}

// A short code that lets someone join a room.
public class Invite
{
    public string Code { get; set; } = "";
    public Guid RoomId { get; set; }
    public DateTimeOffset ExpiresAt { get; set; }
    public Room Room { get; set; } = null!;
}

// One recording. The audio is in Supabase Storage; this row says who sent it, where, and what was said.
public class VoiceNote
{
    public Guid Id { get; set; }
    public Guid RoomId { get; set; }
    public Guid SenderId { get; set; }
    public string AudioPath { get; set; } = "";
    public float DurationSec { get; set; }
    // Loudness from 0 to 1, for drawing the waveform.
    public float[] Peaks { get; set; } = [];
    public Guid? ReplyToId { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;

    public string Status { get; set; } = VoiceNoteStatus.Uploading;
    public int Attempts { get; set; }
    public string? LanguageCode { get; set; }
    // In the language's own script, and the same words in English letters.
    public string? Transcript { get; set; }
    public string? AsSpoken { get; set; }
    // Language code to text, filled in as people ask for each language.
    public Dictionary<string, string> Translations { get; set; } = [];
    // Word-level timestamps from Sarvam STT, stored as JSONB.
    public List<WordTimestamp>? Words { get; set; }
    // Client-detected audio events (e.g. laughter bursts), stored as JSONB.
    public List<AudioEvent>? AudioEvents { get; set; }
    // 768-dim multilingual semantic embedding from Sarvam Token Factory (embeddinggemma-2).
    public float[]? Embedding { get; set; }

    public Room Room { get; set; } = null!;
    public Profile Sender { get; set; } = null!;
    public VoiceNote? ReplyTo { get; set; }
}

public static class VoiceNoteStatus
{
    public const string Uploading = "uploading"; // Nobody can see it yet.
    public const string Pending = "pending";     // Sent, waiting for its transcript.
    public const string Done = "done";
    public const string Failed = "failed";       // Still plays, but has no transcript.
}

// Records that a user has heard a voice note.
public class VoiceNoteRead
{
    public Guid NoteId { get; set; }
    public Guid UserId { get; set; }
    public DateTimeOffset HeardAt { get; set; } = DateTimeOffset.UtcNow;

    public VoiceNote Note { get; set; } = null!;
    public Profile User { get; set; } = null!;
}

// One live audio call in a room. Tracks and markers belong to it; once it ends, the AI picks clips.
public class CallSession
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid RoomId { get; set; }
    public DateTimeOffset StartedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset? EndedAt { get; set; }
    public string Status { get; set; } = CallSessionStatus.Active;
    public int Attempts { get; set; }
    public string? Error { get; set; }

    public Room Room { get; set; } = null!;
    public List<CallTrack> Tracks { get; set; } = [];
    public List<CallMarker> Markers { get; set; } = [];
    public List<CallClip> Clips { get; set; } = [];
}

public static class CallSessionStatus
{
    public const string Active = "active";
    public const string Processing = "processing";
    public const string Done = "done";
    public const string Failed = "failed";
}

// One participant's mic recording during a live call.
public class CallTrack
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid SessionId { get; set; }
    public Guid UserId { get; set; }
    public string AudioPath { get; set; } = "";
    public DateTimeOffset StartedAt { get; set; } = DateTimeOffset.UtcNow;
    public float DurationSec { get; set; }
    public float[] Peaks { get; set; } = [];
    public string Status { get; set; } = CallTrackStatus.Uploading;
    public string? LanguageCode { get; set; }
    public string? Transcript { get; set; }
    public string? AsSpoken { get; set; }
    // JSON array of TranscriptSegment (timestamps relative to Session.StartedAt).
    public string? SegmentsJson { get; set; }

    public CallSession Session { get; set; } = null!;
    public Profile User { get; set; } = null!;
}

public static class CallTrackStatus
{
    public const string Uploading = "uploading";
    public const string Uploaded = "uploaded";
    public const string Transcribed = "transcribed";
    public const string Failed = "failed";
}

// A candidate moment in a call: "clip_that" button tap or client-detected "volume_spike".
public class CallMarker
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid SessionId { get; set; }
    public Guid UserId { get; set; }
    public string Kind { get; set; } = "clip_that";
    public double OffsetSec { get; set; }
    public double? Intensity { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;

    public CallSession Session { get; set; } = null!;
    public Profile User { get; set; } = null!;
}

// One highlight clip chosen by the AI from a live call. Any speaker in SpeakerIds can delete it.
public class CallClip
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid SessionId { get; set; }
    public Guid RoomId { get; set; }
    public string Title { get; set; } = "";
    public string Reason { get; set; } = "";
    public string Vibe { get; set; } = "highlight";
    public string HighlightType { get; set; } = "highlight";
    public double Score { get; set; }
    public double StartSec { get; set; }
    public double EndSec { get; set; }
    public Guid[] SpeakerIds { get; set; } = [];
    public List<CallClipSegment> Segments { get; set; } = [];
    // 768-dim multilingual semantic embedding from Sarvam Token Factory (embeddinggemma-2).
    public float[]? Embedding { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;

    public CallSession Session { get; set; } = null!;
    public Room Room { get; set; } = null!;
    public List<RoomSavedClip> SavedInRooms { get; set; } = [];
}

// Records that a clip/memory has been saved/shared to a room for all its members.
public class RoomSavedClip
{
    public Guid RoomId { get; set; }
    public Guid ClipId { get; set; }
    public Guid SavedByUserId { get; set; }
    public DateTimeOffset SavedAt { get; set; } = DateTimeOffset.UtcNow;

    public Room Room { get; set; } = null!;
    public CallClip Clip { get; set; } = null!;
    public Profile SavedByUser { get; set; } = null!;
}

public record CallClipSegment(
    Guid Id,
    Guid TrackId,
    Guid SenderId,
    string AudioPath,
    double StartSec,
    double EndSec,
    float DurationSec,
    float[] Peaks,
    string? LanguageCode,
    string? AsSpoken,
    Dictionary<string, string>? Translations = null);

public record AudioEvent(string Kind, double StartSec, double EndSec, double Confidence);

public static class StickerType
{
    public const string Phrase = "phrase";
    public const string Laugh = "laugh";
}

public static class StickerStatus
{
    public const string Pending = "pending";
    public const string Approved = "approved";
    public const string Rejected = "rejected";
}

// A reusable voice sticker (catchphrase or laugh) extracted from a room's voice notes or calls.
public class Sticker
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid SourceRoomId { get; set; }
    public string PhraseKey { get; set; } = "";
    public string DisplayText { get; set; } = "";
    public string Type { get; set; } = StickerType.Phrase;
    public string Status { get; set; } = StickerStatus.Pending;
    public string AudioPath { get; set; } = "";
    public double StartSec { get; set; }
    public double EndSec { get; set; }
    public float DurationSec { get; set; }
    public Guid? SourceNoteId { get; set; }
    public Guid? SourceClipId { get; set; }
    public string? AccentColor { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset? ApprovedAt { get; set; }
    public DateTimeOffset? RejectedAt { get; set; }

    public Room SourceRoom { get; set; } = null!;
    public VoiceNote? SourceNote { get; set; }
    public CallClip? SourceClip { get; set; }
    public List<StickerSpeaker> Speakers { get; set; } = [];
    public List<RoomSavedSticker> SavedInRooms { get; set; } = [];
    public List<NoteReaction> NoteReactions { get; set; } = [];
    public List<MemoryReaction> MemoryReactions { get; set; } = [];
}

// Links a speaker whose voice is in a sticker. Speakers can reject or delete the sticker.
public class StickerSpeaker
{
    public Guid StickerId { get; set; }
    public Guid UserId { get; set; }

    public Sticker Sticker { get; set; } = null!;
    public Profile User { get; set; } = null!;
}

// Records that an approved sticker is saved to a room's sticker drawer.
public class RoomSavedSticker
{
    public Guid RoomId { get; set; }
    public Guid StickerId { get; set; }
    public Guid SavedByUserId { get; set; }
    public DateTimeOffset SavedAt { get; set; } = DateTimeOffset.UtcNow;

    public Room Room { get; set; } = null!;
    public Sticker Sticker { get; set; } = null!;
    public Profile SavedByUser { get; set; } = null!;
}

// A user's single sticker reaction on a voice note.
public class NoteReaction
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid NoteId { get; set; }
    public Guid StickerId { get; set; }
    public Guid UserId { get; set; }
    public Guid RoomId { get; set; }
    public int SlotIndex { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;

    public VoiceNote Note { get; set; } = null!;
    public Sticker Sticker { get; set; } = null!;
    public Profile User { get; set; } = null!;
    public Room Room { get; set; } = null!;
}

// A user's single sticker reaction on a memory clip.
public class MemoryReaction
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid ClipId { get; set; }
    public Guid StickerId { get; set; }
    public Guid UserId { get; set; }
    public Guid RoomId { get; set; }
    public int SlotIndex { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;

    public CallClip Clip { get; set; } = null!;
    public Sticker Sticker { get; set; } = null!;
    public Profile User { get; set; } = null!;
    public Room Room { get; set; } = null!;
}
