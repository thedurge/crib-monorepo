namespace Crib.Api.Data;

// One row per person. The Id is the same id Supabase Auth gave the user.
public class Profile
{
    public Guid Id { get; set; }
    public string DisplayName { get; set; } = "";
    public string PreferredLang { get; set; } = "en-IN";
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}

// A room is one circle: family, college friends, and so on.
public class Room
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string Name { get; set; } = "";
    public Guid CreatedBy { get; set; }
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
