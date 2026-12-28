using System.Text.Json;
using Crib.Api.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;

namespace Crib.Api.Data;

public class CribDbContext(DbContextOptions<CribDbContext> options) : DbContext(options)
{
    // Our tables live in their own schema, not in "public". See the guide for why.
    public const string Schema = "crib";

    public DbSet<Profile> Profiles => Set<Profile>();
    public DbSet<Room> Rooms => Set<Room>();
    public DbSet<RoomMember> RoomMembers => Set<RoomMember>();
    public DbSet<Invite> Invites => Set<Invite>();
    public DbSet<VoiceNote> VoiceNotes => Set<VoiceNote>();
    public DbSet<VoiceNoteRead> VoiceNoteReads => Set<VoiceNoteRead>();
    public DbSet<CallSession> CallSessions => Set<CallSession>();
    public DbSet<CallTrack> CallTracks => Set<CallTrack>();
    public DbSet<CallMarker> CallMarkers => Set<CallMarker>();
    public DbSet<CallClip> CallClips => Set<CallClip>();
    public DbSet<RoomSavedClip> RoomSavedClips => Set<RoomSavedClip>();
    public DbSet<Sticker> Stickers => Set<Sticker>();
    public DbSet<StickerSpeaker> StickerSpeakers => Set<StickerSpeaker>();
    public DbSet<RoomSavedSticker> RoomSavedStickers => Set<RoomSavedSticker>();
    public DbSet<NoteReaction> NoteReactions => Set<NoteReaction>();
    public DbSet<MemoryReaction> MemoryReactions => Set<MemoryReaction>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.HasDefaultSchema(Schema);

        modelBuilder.Entity<Profile>(entity =>
        {
            entity.Property(p => p.DisplayName).HasMaxLength(80);
            entity.Property(p => p.PreferredLang).HasMaxLength(10);
            entity.Property(p => p.TranscriptLang).HasMaxLength(10);
            entity.Property(p => p.PhotoPath).HasMaxLength(120);
            entity.Property(p => p.Bubble).HasColumnType("jsonb").HasConversion(
                value => JsonSerializer.Serialize(value, JsonSerializerOptions.Web),
                json => JsonSerializer.Deserialize<BubbleStyle>(json, JsonSerializerOptions.Web)!);
        });

        modelBuilder.Entity<Room>(entity =>
        {
            entity.Property(r => r.Name).HasMaxLength(80);
            entity.Property(r => r.PhotoPath).HasMaxLength(120);
        });

        modelBuilder.Entity<RoomMember>(entity =>
        {
            // A person can be in a room only once.
            entity.HasKey(m => new { m.RoomId, m.UserId });
            entity.HasOne(m => m.Room).WithMany(r => r.Members).HasForeignKey(m => m.RoomId);
            entity.HasOne(m => m.User).WithMany().HasForeignKey(m => m.UserId);
        });

        modelBuilder.Entity<Invite>(entity =>
        {
            entity.HasKey(i => i.Code);
            entity.Property(i => i.Code).HasMaxLength(12);
            entity.HasOne(i => i.Room).WithMany().HasForeignKey(i => i.RoomId);
        });

        // This table was first made with plain SQL, so its names are spelled out here.
        modelBuilder.Entity<VoiceNote>(entity =>
        {
            entity.ToTable("voice_notes");
            entity.HasKey(n => n.Id).HasName("voice_notes_pkey");
            entity.Property(n => n.Id).HasColumnName("id").ValueGeneratedNever();
            entity.Property(n => n.RoomId).HasColumnName("room_id");
            entity.Property(n => n.SenderId).HasColumnName("sender_id");
            entity.Property(n => n.AudioPath).HasColumnName("audio_path");
            entity.Property(n => n.DurationSec).HasColumnName("duration_sec");
            entity.Property(n => n.Peaks).HasColumnName("peaks");
            entity.Property(n => n.ReplyToId).HasColumnName("reply_to_id");
            entity.Property(n => n.CreatedAt).HasColumnName("created_at");
            entity.Property(n => n.Status).HasColumnName("status");
            entity.Property(n => n.Attempts).HasColumnName("attempts");
            entity.Property(n => n.LanguageCode).HasColumnName("language_code");
            entity.Property(n => n.Transcript).HasColumnName("transcript");
            entity.Property(n => n.AsSpoken).HasColumnName("as_spoken");
            entity.Property(n => n.Translations).HasColumnName("translations").HasColumnType("jsonb")
                .HasConversion(
                    value => JsonSerializer.Serialize(value, JsonSerializerOptions.Default),
                    json => JsonSerializer.Deserialize<Dictionary<string, string>>(json, JsonSerializerOptions.Default) ?? new(),
                    new ValueComparer<Dictionary<string, string>>(
                        (a, b) => a!.Count == b!.Count && !a.Except(b).Any(),
                        value => value.Count,
                        value => new Dictionary<string, string>(value)));
            entity.Property(n => n.Words).HasColumnName("words").HasColumnType("jsonb")
                .HasConversion(
                    value => value == null ? null : JsonSerializer.Serialize(value, JsonSerializerOptions.Web),
                    json => json == null ? null : JsonSerializer.Deserialize<List<WordTimestamp>>(json, JsonSerializerOptions.Web),
                    new ValueComparer<List<WordTimestamp>?>(
                        (a, b) => JsonSerializer.Serialize(a, JsonSerializerOptions.Web) == JsonSerializer.Serialize(b, JsonSerializerOptions.Web),
                        value => value == null ? 0 : JsonSerializer.Serialize(value, JsonSerializerOptions.Web).GetHashCode(),
                        value => value == null ? null : value.ToList()));
            entity.Property(n => n.AudioEvents).HasColumnName("audio_events").HasColumnType("jsonb")
                .HasConversion(
                    value => value == null ? null : JsonSerializer.Serialize(value, JsonSerializerOptions.Web),
                    json => json == null ? null : JsonSerializer.Deserialize<List<AudioEvent>>(json, JsonSerializerOptions.Web),
                    new ValueComparer<List<AudioEvent>?>(
                        (a, b) => JsonSerializer.Serialize(a, JsonSerializerOptions.Web) == JsonSerializer.Serialize(b, JsonSerializerOptions.Web),
                        value => value == null ? 0 : JsonSerializer.Serialize(value, JsonSerializerOptions.Web).GetHashCode(),
                        value => value == null ? null : value.ToList()));
            entity.Property(n => n.Embedding).HasColumnName("embedding");

            entity.HasIndex(n => n.AudioPath).IsUnique().HasDatabaseName("voice_notes_audio_path_key");
            entity.HasIndex(n => new { n.RoomId, n.CreatedAt }).HasDatabaseName("voice_notes_room_created");
            entity.HasIndex(n => n.SenderId).HasDatabaseName("voice_notes_sender");
            entity.HasIndex(n => n.ReplyToId).HasDatabaseName("voice_notes_reply_to");

            entity.HasOne(n => n.Room).WithMany().HasForeignKey(n => n.RoomId)
                .HasConstraintName("voice_notes_room_id_fkey").OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(n => n.Sender).WithMany().HasForeignKey(n => n.SenderId)
                .HasConstraintName("voice_notes_sender_id_fkey").OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(n => n.ReplyTo).WithMany().HasForeignKey(n => n.ReplyToId)
                .HasConstraintName("voice_notes_reply_to_id_fkey").OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<VoiceNoteRead>(entity =>
        {
            entity.HasKey(r => new { r.NoteId, r.UserId });
            entity.HasIndex(r => r.UserId);
            entity.HasOne(r => r.Note).WithMany().HasForeignKey(r => r.NoteId).OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(r => r.User).WithMany().HasForeignKey(r => r.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<CallSession>(entity =>
        {
            entity.Property(s => s.Status).HasMaxLength(24);
            entity.HasIndex(s => new { s.RoomId, s.Status });
            entity.HasOne(s => s.Room).WithMany().HasForeignKey(s => s.RoomId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<CallTrack>(entity =>
        {
            entity.Property(t => t.Status).HasMaxLength(24);
            entity.HasIndex(t => t.AudioPath).IsUnique();
            entity.HasIndex(t => t.SessionId);
            entity.HasOne(t => t.Session).WithMany(s => s.Tracks).HasForeignKey(t => t.SessionId).OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(t => t.User).WithMany().HasForeignKey(t => t.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<CallMarker>(entity =>
        {
            entity.Property(m => m.Kind).HasMaxLength(32);
            entity.HasIndex(m => m.SessionId);
            entity.HasOne(m => m.Session).WithMany(s => s.Markers).HasForeignKey(m => m.SessionId).OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(m => m.User).WithMany().HasForeignKey(m => m.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<CallClip>(entity =>
        {
            entity.Property(c => c.Title).HasMaxLength(160);
            entity.Property(c => c.Vibe).HasMaxLength(40);
            entity.Property(c => c.HighlightType).HasMaxLength(40);
            entity.Property(c => c.Segments).HasColumnType("jsonb").HasConversion(
                value => JsonSerializer.Serialize(value, JsonSerializerOptions.Web),
                json => JsonSerializer.Deserialize<List<CallClipSegment>>(json, JsonSerializerOptions.Web) ?? new List<CallClipSegment>(),
                new ValueComparer<List<CallClipSegment>>(
                    (a, b) => JsonSerializer.Serialize(a, JsonSerializerOptions.Web) == JsonSerializer.Serialize(b, JsonSerializerOptions.Web),
                    value => JsonSerializer.Serialize(value, JsonSerializerOptions.Web).GetHashCode(),
                    value => value.ToList()));
            entity.HasIndex(c => new { c.RoomId, c.CreatedAt });
            entity.HasOne(c => c.Session).WithMany(s => s.Clips).HasForeignKey(c => c.SessionId).OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(c => c.Room).WithMany().HasForeignKey(c => c.RoomId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<RoomSavedClip>(entity =>
        {
            entity.HasKey(s => new { s.RoomId, s.ClipId });
            entity.HasIndex(s => s.ClipId);
            entity.HasOne(s => s.Room).WithMany().HasForeignKey(s => s.RoomId).OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(s => s.Clip).WithMany(c => c.SavedInRooms).HasForeignKey(s => s.ClipId).OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(s => s.SavedByUser).WithMany().HasForeignKey(s => s.SavedByUserId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<Sticker>(entity =>
        {
            entity.ToTable("stickers");
            entity.Property(s => s.PhraseKey).HasMaxLength(160);
            entity.Property(s => s.DisplayText).HasMaxLength(120);
            entity.Property(s => s.Type).HasMaxLength(24);
            entity.Property(s => s.Status).HasMaxLength(24);
            entity.Property(s => s.AccentColor).HasMaxLength(24);
            entity.HasIndex(s => new { s.SourceRoomId, s.Status });
            entity.HasIndex(s => new { s.SourceRoomId, s.PhraseKey });
            entity.HasOne(s => s.SourceRoom).WithMany().HasForeignKey(s => s.SourceRoomId).OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(s => s.SourceNote).WithMany().HasForeignKey(s => s.SourceNoteId).OnDelete(DeleteBehavior.SetNull);
            entity.HasOne(s => s.SourceClip).WithMany().HasForeignKey(s => s.SourceClipId).OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<StickerSpeaker>(entity =>
        {
            entity.ToTable("sticker_speakers");
            entity.HasKey(s => new { s.StickerId, s.UserId });
            entity.HasIndex(s => s.UserId);
            entity.HasOne(s => s.Sticker).WithMany(st => st.Speakers).HasForeignKey(s => s.StickerId).OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(s => s.User).WithMany().HasForeignKey(s => s.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<RoomSavedSticker>(entity =>
        {
            entity.ToTable("room_saved_stickers");
            entity.HasKey(s => new { s.RoomId, s.StickerId });
            entity.HasIndex(s => s.StickerId);
            entity.HasOne(s => s.Room).WithMany().HasForeignKey(s => s.RoomId).OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(s => s.Sticker).WithMany(st => st.SavedInRooms).HasForeignKey(s => s.StickerId).OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(s => s.SavedByUser).WithMany().HasForeignKey(s => s.SavedByUserId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<NoteReaction>(entity =>
        {
            entity.ToTable("note_reactions");
            entity.HasKey(r => r.Id);
            entity.HasIndex(r => new { r.NoteId, r.UserId }).IsUnique();
            entity.HasIndex(r => r.StickerId);
            entity.HasOne(r => r.Note).WithMany().HasForeignKey(r => r.NoteId).OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(r => r.Sticker).WithMany(s => s.NoteReactions).HasForeignKey(r => r.StickerId).OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(r => r.User).WithMany().HasForeignKey(r => r.UserId).OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(r => r.Room).WithMany().HasForeignKey(r => r.RoomId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<MemoryReaction>(entity =>
        {
            entity.ToTable("memory_reactions");
            entity.HasKey(r => r.Id);
            entity.HasIndex(r => new { r.ClipId, r.UserId }).IsUnique();
            entity.HasIndex(r => r.StickerId);
            entity.HasOne(r => r.Clip).WithMany().HasForeignKey(r => r.ClipId).OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(r => r.Sticker).WithMany(s => s.MemoryReactions).HasForeignKey(r => r.StickerId).OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(r => r.User).WithMany().HasForeignKey(r => r.UserId).OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(r => r.Room).WithMany().HasForeignKey(r => r.RoomId).OnDelete(DeleteBehavior.Cascade);
        });
    }
}
