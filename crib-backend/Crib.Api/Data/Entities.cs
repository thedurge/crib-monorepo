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
