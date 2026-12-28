using Crib.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace Crib.Api.Services;

public class StickerDetectionService(
    CribDbContext db,
    ISarvamClient sarvam,
    AudioCutter audioCutter,
    ILogger<StickerDetectionService> logger) : IStickerDetectionService
{
    public const string LaughPhraseKey = "__laugh__";

    private static readonly HashSet<string> LaughEventKinds = new(StringComparer.OrdinalIgnoreCase)
    {
        "laughter",
        "giggle",
        "chuckle"
    };

    private static readonly string[] AccentPalette =
    [
        "#E86A4A",
        "#D97706",
        "#0F766E",
        "#2563EB",
        "#7C3AED",
        "#DB2777",
        "#4D7C0F"
    ];

    public async Task<List<Sticker>> DetectForRoomAsync(Guid roomId, CancellationToken ct = default)
    {
        var notes = await db.VoiceNotes
            .Where(n => n.RoomId == roomId && n.Status == VoiceNoteStatus.Done)
            .OrderBy(n => n.CreatedAt)
            .ToListAsync(ct);

        if (notes.Count == 0) return [];

        // Load ALL existing stickers for this room (pending, approved, AND rejected) with their speakers.
        var existingRows = await db.StickerSpeakers
            .Where(ss => ss.Sticker.SourceRoomId == roomId)
            .Select(ss => new
            {
                ss.UserId,
                ss.Sticker.PhraseKey,
                ss.Sticker.DisplayText,
                ss.Sticker.Type,
                ss.Sticker.Status
            })
            .ToListAsync(ct);

        var existingBySpeaker = existingRows
            .GroupBy(r => r.UserId)
            .ToDictionary(
                g => g.Key,
                g => g.Select(r => new ExistingStickerSummary(r.PhraseKey, r.DisplayText, r.Type, r.Status)).ToList());

        var created = new List<Sticker>();

        await DetectPhraseStickersAsync(roomId, notes, existingBySpeaker, created, ct);
        await DetectLaughStickersAsync(roomId, notes, existingBySpeaker, created, ct);

        if (created.Count > 0)
        {
            await db.SaveChangesAsync(ct);
        }

        return created;
    }

    private async Task DetectPhraseStickersAsync(
        Guid roomId,
        List<VoiceNote> notes,
        Dictionary<Guid, List<ExistingStickerSummary>> existingBySpeaker,
        List<Sticker> created,
        CancellationToken ct)
    {
        var candidates = PhraseNormalizer.ExtractRepeatedPhrases(notes);
        if (candidates.Count == 0) return;

        foreach (var speakerGroup in candidates.GroupBy(c => c.SpeakerId))
        {
            var speakerId = speakerGroup.Key;
            if (!existingBySpeaker.TryGetValue(speakerId, out var speakerExisting))
            {
                speakerExisting = [];
                existingBySpeaker[speakerId] = speakerExisting;
            }

            var existingKeys = new HashSet<string>(
                speakerExisting
                    .Where(e => string.Equals(e.Type, StickerType.Phrase, StringComparison.OrdinalIgnoreCase))
                    .Select(e => PhraseNormalizer.Normalize(e.PhraseKey)),
                StringComparer.Ordinal);

            var freshCandidates = speakerGroup
                .Where(c => !existingKeys.Contains(c.PhraseKey))
                .ToList();

            if (freshCandidates.Count == 0) continue;

            var candidateById = new Dictionary<string, RepeatedPhraseCandidate>(StringComparer.OrdinalIgnoreCase);
            var judgeInputs = new List<StickerCandidateInput>(freshCandidates.Count);
            for (var idx = 0; idx < freshCandidates.Count; idx++)
            {
                var c = freshCandidates[idx];
                var id = $"c{idx}";
                candidateById[id] = c;
                judgeInputs.Add(new StickerCandidateInput(
                    PhraseKey: c.PhraseKey,
                    SampleText: c.SampleText,
                    Occurrences: c.DistinctNoteCount,
                    ElicitedResponses: c.ElicitedResponseCount,
                    ResponseSnippets: c.ResponseSnippets,
                    Id: id));
            }

            List<StickerCandidateVerdict> verdicts;
            try
            {
                verdicts = await sarvam.JudgeStickerCandidatesAsync(judgeInputs, ct);
            }
            catch (OperationCanceledException) when (ct.IsCancellationRequested)
            {
                throw;
            }
            catch (Exception ex)
            {
                logger.LogWarning(ex, "Sarvam sticker judging failed for room {RoomId}, speaker {SpeakerId}.", roomId, speakerId);
                continue;
            }

            var candidateByKey = new Dictionary<string, RepeatedPhraseCandidate>(StringComparer.Ordinal);
            foreach (var c in freshCandidates)
            {
                candidateByKey[c.PhraseKey] = c;
                var sampleNorm = PhraseNormalizer.Normalize(c.SampleText);
                if (!string.IsNullOrEmpty(sampleNorm))
                {
                    candidateByKey.TryAdd(sampleNorm, c);
                }
            }

            var matchedKeys = new HashSet<string>(StringComparer.Ordinal);
            foreach (var verdict in verdicts.Where(v => v.IsStickerWorthy))
            {
                var candidate = MatchVerdictToCandidate(verdict, candidateById, candidateByKey, freshCandidates);
                if (candidate is null)
                {
                    continue;
                }

                if (!matchedKeys.Add(candidate.PhraseKey)) continue;

                var isSimilar = await sarvam.IsSemanticallySimilarStickerAsync(
                    candidate.SampleText,
                    StickerType.Phrase,
                    speakerExisting,
                    ct);

                if (isSimilar) continue;

                var stickerId = Guid.NewGuid();
                var cut = await audioCutter.CutAndUploadAsync(
                    stickerId,
                    candidate.BestTake.AudioPath,
                    candidate.BestTake.StartSec,
                    candidate.BestTake.EndSec,
                    ct);

                var displayText = string.IsNullOrWhiteSpace(verdict.DisplayText) ||
                                  string.Equals(verdict.DisplayText, verdict.PhraseKey, StringComparison.Ordinal) &&
                                  !string.Equals(PhraseNormalizer.Normalize(verdict.PhraseKey), candidate.PhraseKey, StringComparison.Ordinal)
                    ? candidate.SampleText
                    : verdict.DisplayText.Trim();
                if (displayText.Length > 120) displayText = displayText[..120].TrimEnd();

                var sticker = new Sticker
                {
                    Id = stickerId,
                    SourceRoomId = roomId,
                    PhraseKey = candidate.PhraseKey.Length > 160 ? candidate.PhraseKey[..160] : candidate.PhraseKey,
                    DisplayText = displayText,
                    Type = StickerType.Phrase,
                    Status = StickerStatus.Pending,
                    AudioPath = cut.AudioPath,
                    StartSec = cut.StartSec,
                    EndSec = cut.EndSec,
                    DurationSec = cut.DurationSec,
                    SourceNoteId = candidate.BestTake.NoteId,
                    AccentColor = PickAccentColor(stickerId),
                    CreatedAt = DateTimeOffset.UtcNow
                };

                db.Stickers.Add(sticker);
                db.StickerSpeakers.Add(new StickerSpeaker
                {
                    StickerId = sticker.Id,
                    UserId = speakerId
                });

                created.Add(sticker);
                speakerExisting.Add(new ExistingStickerSummary(
                    sticker.PhraseKey,
                    sticker.DisplayText,
                    sticker.Type,
                    sticker.Status));
            }
        }
    }

    private async Task DetectLaughStickersAsync(
        Guid roomId,
        List<VoiceNote> notes,
        Dictionary<Guid, List<ExistingStickerSummary>> existingBySpeaker,
        List<Sticker> created,
        CancellationToken ct)
    {
        var laughEventsBySpeaker = notes
            .Where(n => n.AudioEvents is { Count: > 0 })
            .SelectMany(n => n.AudioEvents!
                .Where(ev => LaughEventKinds.Contains(ev.Kind))
                .Select(ev => new { Note = n, Event = ev }))
            .GroupBy(x => x.Note.SenderId);

        foreach (var group in laughEventsBySpeaker)
        {
            var speakerId = group.Key;

            // Enforce max ONE laugh sticker per speaker per room (across pending, approved, and rejected).
            if (existingBySpeaker.TryGetValue(speakerId, out var existing) &&
                existing.Any(e => string.Equals(e.Type, StickerType.Laugh, StringComparison.OrdinalIgnoreCase)))
            {
                continue;
            }

            var best = group
                .OrderByDescending(x => x.Event.Confidence)
                .ThenByDescending(x => ScoreLaughDuration(x.Event.EndSec - x.Event.StartSec))
                .ThenByDescending(x => x.Note.CreatedAt)
                .First();

            var (startSec, endSec) = PhraseNormalizer.ClampWithPadding(
                best.Event.StartSec,
                best.Event.EndSec,
                best.Note.DurationSec);

            var stickerId = Guid.NewGuid();
            var cut = await audioCutter.CutAndUploadAsync(
                stickerId,
                best.Note.AudioPath,
                startSec,
                endSec,
                ct);

            var sticker = new Sticker
            {
                Id = stickerId,
                SourceRoomId = roomId,
                PhraseKey = LaughPhraseKey,
                DisplayText = "Haha",
                Type = StickerType.Laugh,
                Status = StickerStatus.Pending,
                AudioPath = cut.AudioPath,
                StartSec = cut.StartSec,
                EndSec = cut.EndSec,
                DurationSec = cut.DurationSec,
                SourceNoteId = best.Note.Id,
                AccentColor = PickAccentColor(stickerId),
                CreatedAt = DateTimeOffset.UtcNow
            };

            db.Stickers.Add(sticker);
            db.StickerSpeakers.Add(new StickerSpeaker
            {
                StickerId = sticker.Id,
                UserId = speakerId
            });

            created.Add(sticker);
            if (!existingBySpeaker.TryGetValue(speakerId, out var list))
            {
                list = [];
                existingBySpeaker[speakerId] = list;
            }
            list.Add(new ExistingStickerSummary(sticker.PhraseKey, sticker.DisplayText, sticker.Type, sticker.Status));
        }
    }

    private static RepeatedPhraseCandidate? MatchVerdictToCandidate(
        StickerCandidateVerdict verdict,
        Dictionary<string, RepeatedPhraseCandidate> candidateById,
        Dictionary<string, RepeatedPhraseCandidate> candidateByKey,
        List<RepeatedPhraseCandidate> freshCandidates)
    {
        // 1. Primary deterministic lookup by short candidate ID (e.g. "c0", "c1").
        if (!string.IsNullOrWhiteSpace(verdict.Id) &&
            candidateById.TryGetValue(verdict.Id.Trim(), out var byId))
        {
            return byId;
        }

        // 2. Exact normalized PhraseKey / SampleText lookup.
        var keyNorm = PhraseNormalizer.Normalize(verdict.PhraseKey);
        if (keyNorm.Length > 0 && candidateByKey.TryGetValue(keyNorm, out var byKey))
        {
            return byKey;
        }

        var displayNorm = PhraseNormalizer.Normalize(verdict.DisplayText);
        if (displayNorm.Length > 0 && candidateByKey.TryGetValue(displayNorm, out var byDisplay))
        {
            return byDisplay;
        }

        // 3. Whole-token containment or Jaccard similarity (>= 0.5) fallback when LLM omits Id
        //    and slightly mutates a character in PhraseKey or shortens DisplayText.
        RepeatedPhraseCandidate? best = null;
        var bestScore = 0.0;

        foreach (var candidate in freshCandidates)
        {
            var score = Math.Max(
                ScoreFuzzyCandidateMatch(keyNorm, candidate.PhraseKey),
                ScoreFuzzyCandidateMatch(displayNorm, candidate.PhraseKey));

            if (score >= 0.5 && score > bestScore)
            {
                bestScore = score;
                best = candidate;
            }
        }

        return best;
    }

    private static double ScoreFuzzyCandidateMatch(string verdictNorm, string candidateKey)
    {
        if (string.IsNullOrEmpty(verdictNorm) || string.IsNullOrEmpty(candidateKey)) return 0.0;

        var jaccard = PhraseNormalizer.JaccardSimilarity(verdictNorm, candidateKey);
        var paddedCandidate = $" {candidateKey} ";
        var paddedVerdict = $" {verdictNorm} ";

        if (paddedCandidate.Contains(paddedVerdict, StringComparison.Ordinal) ||
            paddedVerdict.Contains(paddedCandidate, StringComparison.Ordinal))
        {
            var tokenCountRatio = (double)Math.Min(verdictNorm.Length, candidateKey.Length) /
                                  Math.Max(verdictNorm.Length, candidateKey.Length);
            return Math.Max(jaccard, 0.5 + 0.5 * tokenCountRatio);
        }

        return jaccard;
    }

    private static double ScoreLaughDuration(double durationSec) =>
        durationSec is >= 0.6 and <= 4.0 ? 1.0 : 0.0;

    private static string PickAccentColor(Guid id)
    {
        var index = Math.Abs(id.GetHashCode()) % AccentPalette.Length;
        return AccentPalette[index];
    }
}
