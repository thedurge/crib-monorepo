using System.Security.Claims;
using Crib.Api.Controllers;
using Crib.Api.Data;
using Crib.Api.Models;
using Crib.Api.Services;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;

namespace Crib.Api.Tests;

public class VoiceStickersTests : IDisposable
{
    private readonly SqliteConnection _conn;
    private readonly CribDbContext _db;
    private readonly SupabaseStorage _storage;
    private readonly AudioCutter _cutter;

    public VoiceStickersTests()
    {
        _conn = new SqliteConnection("DataSource=:memory:");
        _conn.Open();

        var options = new DbContextOptionsBuilder<CribDbContext>()
            .UseSqlite(_conn)
            .Options;

        _db = new TestCribDbContext(options);
        _db.Database.EnsureCreated();

        var cfg = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["Supabase:Url"] = "https://test.supabase.co",
            ["Supabase:SecretKey"] = "test-secret-key"
        }).Build();
        _storage = new SupabaseStorage(new HttpClient(new FakeStorageHandler()), cfg);
        _cutter = new AudioCutter(_storage, cfg, NullLogger<AudioCutter>.Instance);
    }

    public void Dispose()
    {
        _db.Dispose();
        _conn.Dispose();
    }

    private StickersController CreateController(Guid userId)
    {
        var controller = new StickersController(_db, _storage);
        var identity = new ClaimsIdentity([new Claim("sub", userId.ToString())], "Test");
        controller.ControllerContext = new ControllerContext
        {
            HttpContext = new DefaultHttpContext { User = new ClaimsPrincipal(identity) }
        };
        return controller;
    }

    private async Task<(Profile Alice, Profile Bob, Profile Charlie, Room RoomA, Room RoomB)> SeedUsersAndRoomsAsync()
    {
        var alice = new Profile { Id = Guid.NewGuid(), DisplayName = "Alice" };
        var bob = new Profile { Id = Guid.NewGuid(), DisplayName = "Bob" };
        var charlie = new Profile { Id = Guid.NewGuid(), DisplayName = "Charlie" };
        var roomA = new Room { Id = Guid.NewGuid(), Name = "Family", CreatedBy = alice.Id };
        var roomB = new Room { Id = Guid.NewGuid(), Name = "College", CreatedBy = bob.Id };

        _db.Profiles.AddRange(alice, bob, charlie);
        _db.Rooms.AddRange(roomA, roomB);
        _db.RoomMembers.AddRange(
            new RoomMember { RoomId = roomA.Id, UserId = alice.Id },
            new RoomMember { RoomId = roomA.Id, UserId = bob.Id },
            new RoomMember { RoomId = roomB.Id, UserId = bob.Id },
            new RoomMember { RoomId = roomB.Id, UserId = charlie.Id }
        );
        await _db.SaveChangesAsync();
        return (alice, bob, charlie, roomA, roomB);
    }

    [Fact]
    public async Task Dedupe_RepeatedPhrase_And_LaughterAudioEvent_EnforcesSemanticAndMaxOneLaugh()
    {
        var (alice, _, _, roomA, _) = await SeedUsersAndRoomsAsync();

        // Two notes by Alice repeating "no way bro", plus a third note with transcript "hahaha" (no audio event)
        // and one note with an actual laughter audio event.
        _db.VoiceNotes.AddRange(
            new VoiceNote
            {
                Id = Guid.NewGuid(), RoomId = roomA.Id, SenderId = alice.Id,
                AudioPath = "notes/1.webm", DurationSec = 4f, Status = VoiceNoteStatus.Done,
                AsSpoken = "no way bro",
                Words = [new WordTimestamp("no", 0.5, 0.7), new WordTimestamp("way", 0.7, 0.9), new WordTimestamp("bro", 0.9, 1.2)]
            },
            new VoiceNote
            {
                Id = Guid.NewGuid(), RoomId = roomA.Id, SenderId = alice.Id,
                AudioPath = "notes/2.webm", DurationSec = 4f, Status = VoiceNoteStatus.Done,
                AsSpoken = "no way bro!",
                Words = [new WordTimestamp("no", 1.0, 1.2), new WordTimestamp("way", 1.2, 1.5), new WordTimestamp("bro", 1.5, 1.8)]
            },
            new VoiceNote
            {
                Id = Guid.NewGuid(), RoomId = roomA.Id, SenderId = alice.Id,
                AudioPath = "notes/3.webm", DurationSec = 3f, Status = VoiceNoteStatus.Done,
                AsSpoken = "hahaha that is hilarious",
                AudioEvents = null
            },
            new VoiceNote
            {
                Id = Guid.NewGuid(), RoomId = roomA.Id, SenderId = alice.Id,
                AudioPath = "notes/4.webm", DurationSec = 5f, Status = VoiceNoteStatus.Done,
                AsSpoken = "wait listen",
                AudioEvents = [new AudioEvent("laughter", 1.2, 2.4, 0.92)]
            }
        );
        await _db.SaveChangesAsync();

        var fakeSarvam = new FakeSarvamClient(approveAll: true, similarPhrases: []);
        var detector = new StickerDetectionService(_db, fakeSarvam, _cutter, NullLogger<StickerDetectionService>.Instance);

        var created1 = await detector.DetectForRoomAsync(roomA.Id);
        Assert.Equal(2, created1.Count);
        Assert.Contains(created1, s => s.Type == StickerType.Phrase && s.PhraseKey == "no way bro" && s.Status == StickerStatus.Pending);
        Assert.Contains(created1, s => s.Type == StickerType.Laugh && s.PhraseKey == "__laugh__" && s.Status == StickerStatus.Pending);

        // Run again: both phrase (semantic/exact dedupe against pending) and laugh (max 1 per speaker per room) must NOT duplicate.
        var created2 = await detector.DetectForRoomAsync(roomA.Id);
        Assert.Empty(created2);

        // Reject the phrase sticker and verify a semantically similar phrase is still blocked against rejected stickers.
        var phraseSticker = created1.Single(s => s.Type == StickerType.Phrase);
        phraseSticker.Status = StickerStatus.Rejected;
        await _db.SaveChangesAsync();

        var fakeSarvamSimilar = new FakeSarvamClient(approveAll: true, similarPhrases: ["no way bro"]);
        var detectorSimilar = new StickerDetectionService(_db, fakeSarvamSimilar, _cutter, NullLogger<StickerDetectionService>.Instance);
        var created3 = await detectorSimilar.DetectForRoomAsync(roomA.Id);
        Assert.Empty(created3);
    }

    [Fact]
    public async Task Consent_MemberSaveApprovesPending_SpeakerOnlyCanReject()
    {
        var (alice, bob, _, roomA, _) = await SeedUsersAndRoomsAsync();

        var sticker = new Sticker
        {
            Id = Guid.NewGuid(), SourceRoomId = roomA.Id, PhraseKey = "are you serious",
            DisplayText = "are you serious?!", Type = StickerType.Phrase, Status = StickerStatus.Pending,
            AudioPath = "notes/1.webm", StartSec = 0.2, EndSec = 1.5, DurationSec = 1.3f,
            Speakers = [new StickerSpeaker { UserId = alice.Id }]
        };
        _db.Stickers.Add(sticker);
        await _db.SaveChangesAsync();

        // Bob (non-speaker) cannot reject
        var bobCtrl = CreateController(bob.Id);
        var rejectByBob = await bobCtrl.Reject(sticker.Id, default);
        Assert.IsType<ForbidResult>(rejectByBob);

        // Bob (room member) saving to roomA approves it & auto-saves it in roomA
        var saveResult = await bobCtrl.SaveToRoom(sticker.Id, roomA.Id, default);
        var dto = Assert.IsType<StickerDto>(saveResult.Value);
        Assert.Equal(StickerStatus.Approved, dto.Status);
        Assert.Contains(roomA.Id, dto.SavedToRoomIds);

        // Alice (speaker) rejecting a second pending sticker marks it rejected; saving rejected returns 409
        var sticker2 = new Sticker
        {
            Id = Guid.NewGuid(), SourceRoomId = roomA.Id, PhraseKey = "hold on",
            DisplayText = "hold on", Type = StickerType.Phrase, Status = StickerStatus.Pending,
            AudioPath = "notes/2.webm", StartSec = 0, EndSec = 1, DurationSec = 1f,
            Speakers = [new StickerSpeaker { UserId = alice.Id }]
        };
        _db.Stickers.Add(sticker2);
        await _db.SaveChangesAsync();

        var aliceCtrl = CreateController(alice.Id);
        var rejectByAlice = await aliceCtrl.Reject(sticker2.Id, default);
        Assert.IsType<NoContentResult>(rejectByAlice);

        var saveRejected = await bobCtrl.SaveToRoom(sticker2.Id, roomA.Id, default);
        Assert.IsType<ConflictObjectResult>(saveRejected.Result);
    }

    [Fact]
    public async Task Deletion_SpeakerOnly_CascadesSavesAndReactions()
    {
        var (alice, bob, _, roomA, _) = await SeedUsersAndRoomsAsync();

        var note = new VoiceNote
        {
            Id = Guid.NewGuid(), RoomId = roomA.Id, SenderId = alice.Id,
            AudioPath = "notes/del.webm", DurationSec = 3f, Status = VoiceNoteStatus.Done
        };
        var sticker = new Sticker
        {
            Id = Guid.NewGuid(), SourceRoomId = roomA.Id, PhraseKey = "classic",
            DisplayText = "classic", Type = StickerType.Phrase, Status = StickerStatus.Approved,
            AudioPath = "notes/del.webm", StartSec = 0, EndSec = 1, DurationSec = 1f,
            Speakers = [new StickerSpeaker { UserId = alice.Id }],
            SavedInRooms = [new RoomSavedSticker { RoomId = roomA.Id, SavedByUserId = alice.Id }]
        };
        _db.VoiceNotes.Add(note);
        _db.Stickers.Add(sticker);
        await _db.SaveChangesAsync();

        // Bob attaches sticker to note
        var bobCtrl = CreateController(bob.Id);
        var reactRes = await bobCtrl.UpsertNoteReaction(note.Id, new UpsertReactionRequest(sticker.Id, roomA.Id), default);
        Assert.IsType<ReactionStickerDto>(reactRes.Value);

        // Bob (non-speaker) cannot delete sticker
        Assert.IsType<ForbidResult>(await bobCtrl.Delete(sticker.Id, default));

        // Alice (speaker) deletes sticker -> cascades saves & reactions
        var aliceCtrl = CreateController(alice.Id);
        Assert.IsType<NoContentResult>(await aliceCtrl.Delete(sticker.Id, default));

        Assert.False(await _db.Stickers.AnyAsync(s => s.Id == sticker.Id));
        Assert.False(await _db.RoomSavedStickers.AnyAsync(s => s.StickerId == sticker.Id));
        Assert.False(await _db.NoteReactions.AnyAsync(r => r.StickerId == sticker.Id));
    }

    [Fact]
    public async Task CrossRoomSharing_AutoSavesToTargetRoom_And_SharedMemoryStickersCannotBeSavedByOutsiders()
    {
        var (alice, bob, charlie, roomA, roomB) = await SeedUsersAndRoomsAsync();

        var session = new CallSession { Id = Guid.NewGuid(), RoomId = roomA.Id, Status = CallSessionStatus.Done };
        var clip = new CallClip
        {
            Id = Guid.NewGuid(), SessionId = session.Id, RoomId = roomA.Id, Title = "Funny Call",
            SpeakerIds = [alice.Id, bob.Id],
            SavedInRooms = [new RoomSavedClip { RoomId = roomB.Id, SavedByUserId = bob.Id }]
        };
        var sticker = new Sticker
        {
            Id = Guid.NewGuid(), SourceRoomId = roomA.Id, PhraseKey = "no way",
            DisplayText = "no way!", Type = StickerType.Phrase, Status = StickerStatus.Approved,
            AudioPath = "notes/s.webm", StartSec = 0, EndSec = 1, DurationSec = 1f,
            Speakers = [new StickerSpeaker { UserId = alice.Id }],
            SavedInRooms = [new RoomSavedSticker { RoomId = roomA.Id, SavedByUserId = alice.Id }]
        };
        _db.CallSessions.Add(session);
        _db.CallClips.Add(clip);
        _db.Stickers.Add(sticker);
        await _db.SaveChangesAsync();

        // Alice attaches sticker to the memory in Room A
        var aliceCtrl = CreateController(alice.Id);
        var attached = (await aliceCtrl.UpsertClipReaction(clip.Id, new UpsertReactionRequest(sticker.Id, roomA.Id), default)).Value!;
        Assert.True(attached.IsMine);
        Assert.True(attached.CanSave);

        // Charlie (only in Room B, where clip is shared, NOT in Room A) CANNOT save the sticker to Room B
        var charlieCtrl = CreateController(charlie.Id);
        var charlieSave = await charlieCtrl.SaveToRoom(sticker.Id, roomB.Id, default);
        Assert.IsType<NotFoundObjectResult>(charlieSave.Result);

        // Charlie views the shared clip via ClipsController -> sees the sticker with CanSave = false and IsMine = false
        var clipsCtrl = new ClipsController(_db, _storage);
        clipsCtrl.ControllerContext = charlieCtrl.ControllerContext;
        var charlieClips = await clipsCtrl.GetMyClips(default);
        var sharedClip = Assert.Single(charlieClips);
        var reaction = Assert.Single(sharedClip.Reactions);
        Assert.Equal(sticker.Id, reaction.StickerId);
        Assert.False(reaction.IsMine);
        Assert.False(reaction.CanSave);

        // Bob (in both Room A and Room B) shares the sticker to Room B -> auto-saves it in Room B for Charlie!
        var bobCtrl = CreateController(bob.Id);
        var sharedToB = await bobCtrl.SaveToRoom(sticker.Id, roomB.Id, default);
        Assert.Contains(roomB.Id, sharedToB.Value!.SavedToRoomIds);

        var roomBStickers = await charlieCtrl.GetRoomStickers(roomB.Id, default);
        Assert.Contains(roomBStickers.Value!, s => s.Id == sticker.Id);
    }

    private sealed class TestCribDbContext(DbContextOptions<CribDbContext> options) : CribDbContext(options)
    {
        protected override void OnModelCreating(ModelBuilder modelBuilder)
        {
            base.OnModelCreating(modelBuilder);
            foreach (var entityType in modelBuilder.Model.GetEntityTypes())
            {
                foreach (var prop in entityType.GetProperties())
                {
                    if (prop.ClrType == typeof(DateTimeOffset) || prop.ClrType == typeof(DateTimeOffset?))
                    {
                        prop.SetValueConverter(new Microsoft.EntityFrameworkCore.Storage.ValueConversion.DateTimeOffsetToBinaryConverter());
                    }
                }
            }
        }
    }

    private sealed class FakeStorageHandler : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            var json = "[{\"path\":\"notes/1.webm\",\"signedURL\":\"/signed/1\"},{\"path\":\"notes/2.webm\",\"signedURL\":\"/signed/2\"},{\"path\":\"notes/del.webm\",\"signedURL\":\"/signed/del\"},{\"path\":\"notes/s.webm\",\"signedURL\":\"/signed/s\"}]";
            return Task.FromResult(new HttpResponseMessage(System.Net.HttpStatusCode.OK)
            {
                Content = new StringContent(json, System.Text.Encoding.UTF8, "application/json")
            });
        }
    }

    private sealed class FakeSarvamClient(bool approveAll, HashSet<string> similarPhrases) : ISarvamClient
    {
        public Task<List<StickerCandidateVerdict>> JudgeStickerCandidatesAsync(List<StickerCandidateInput> candidates, CancellationToken ct = default)
            => Task.FromResult(
                candidates.Select(c => new StickerCandidateVerdict(c.PhraseKey, approveAll, c.SampleText, "good")).ToList());

        public Task<bool> IsSemanticallySimilarStickerAsync(string candidatePhrase, string candidateType, List<ExistingStickerSummary> existing, CancellationToken ct = default)
            => Task.FromResult(similarPhrases.Contains(candidatePhrase) || existing.Any(e => e.PhraseKey == candidatePhrase));

        public Task<TranscribeResponse> TranscribeAsync(Stream audioStream, string fileName, string contentType, string? languageCode = null, CancellationToken cancellationToken = default) => throw new NotImplementedException();
        public Task<BatchTranscribeResponse> TranscribeBatchAsync(Stream audioStream, string fileName, string contentType, string? languageCode = null, bool withDiarization = true, int? numSpeakers = null, CancellationToken cancellationToken = default) => throw new NotImplementedException();
        public Task<TranslateResponse> TranslateAsync(TranslateRequest request, CancellationToken cancellationToken = default) => throw new NotImplementedException();
        public Task<string> RomanizeAsync(string text, string? languageCode, CancellationToken cancellationToken = default) => throw new NotImplementedException();
        public Task<ClipSelectionResponse> SelectClipsAsync(ClipSelectionRequest request, CancellationToken cancellationToken = default) => throw new NotImplementedException();
        public Task<VibeTagResponse> TagVibeAsync(VibeTagRequest request, CancellationToken cancellationToken = default) => throw new NotImplementedException();
        public Task<IReadOnlyList<float[]>> EmbedAsync(IReadOnlyList<string> inputs, CancellationToken cancellationToken = default) => throw new NotImplementedException();
    }
}
