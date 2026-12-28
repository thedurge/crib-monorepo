using System.Text;
using System.Text.RegularExpressions;
using Crib.Api.Data;
using Crib.Api.Models;

namespace Crib.Api.Services;

public sealed record PhraseTake(
    Guid NoteId,
    string AudioPath,
    double StartSec,
    double EndSec,
    float NoteDurationSec,
    bool HasWordTimestamps,
    string RawText,
    DateTimeOffset CreatedAt);

public sealed record RepeatedPhraseCandidate(
    Guid SpeakerId,
    string PhraseKey,
    string SampleText,
    int DistinctNoteCount,
    int ElicitedResponseCount,
    List<string> ResponseSnippets,
    PhraseTake BestTake,
    HashSet<Guid> NoteIds);

public static partial class PhraseNormalizer
{
    private const double PadBeforeSec = 0.15;
    private const double PadAfterSec = 0.20;

    private static readonly HashSet<string> StopWords = new(StringComparer.OrdinalIgnoreCase)
    {
        "a", "an", "the", "and", "or", "but", "in", "on", "at", "to", "for", "of", "with",
        "is", "am", "are", "was", "were", "be", "been", "being", "it", "its", "this", "that",
        "i", "you", "he", "she", "we", "they", "me", "him", "her", "us", "them", "my", "your",
        "so", "just", "like", "um", "uh", "hmm", "yeah", "yes", "no", "ok", "okay"
    };

    [GeneratedRegex(@"[^\p{L}\p{M}\p{N}\s]+", RegexOptions.Compiled)]
    private static partial Regex PunctuationRegex();

    [GeneratedRegex(@"\s+", RegexOptions.Compiled)]
    private static partial Regex WhitespaceRegex();

    public static string Normalize(string? text)
    {
        if (string.IsNullOrWhiteSpace(text)) return string.Empty;
        var lowered = text.ToLowerInvariant();
        var stripped = PunctuationRegex().Replace(lowered, " ");
        return WhitespaceRegex().Replace(stripped, " ").Trim();
    }

    public static string[] Tokenize(string? text)
    {
        var normalized = Normalize(text);
        return normalized.Length == 0
            ? []
            : normalized.Split(' ', StringSplitOptions.RemoveEmptyEntries);
    }

    public static double JaccardSimilarity(string? phraseA, string? phraseB)
    {
        var tokensA = new HashSet<string>(Tokenize(phraseA), StringComparer.Ordinal);
        var tokensB = new HashSet<string>(Tokenize(phraseB), StringComparer.Ordinal);
        if (tokensA.Count == 0 && tokensB.Count == 0) return 1.0;
        if (tokensA.Count == 0 || tokensB.Count == 0) return 0.0;

        var intersection = tokensA.Count(tokensB.Contains);
        var union = tokensA.Count + tokensB.Count - intersection;
        return union == 0 ? 0.0 : (double)intersection / union;
    }

    public static List<RepeatedPhraseCandidate> ExtractRepeatedPhrases(
        IReadOnlyList<VoiceNote> notes,
        int minWords = 2,
        int maxWords = 6,
        int minCount = 2)
    {
        if (notes.Count == 0) return [];

        var orderedNotes = notes.OrderBy(n => n.CreatedAt).ToList();
        var responsesByNoteId = BuildResponseMap(orderedNotes);

        var results = new List<RepeatedPhraseCandidate>();
        foreach (var speakerGroup in orderedNotes.GroupBy(n => n.SenderId))
        {
            var speakerId = speakerGroup.Key;
            var phraseOccurrences = new Dictionary<string, Dictionary<Guid, PhraseTake>>(StringComparer.Ordinal);

            foreach (var note in speakerGroup)
            {
                var tokens = ExtractTimedTokens(note);
                if (tokens.Count < minWords) continue;

                for (var i = 0; i < tokens.Count; i++)
                {
                    var maxLen = Math.Min(maxWords, tokens.Count - i);
                    for (var len = minWords; len <= maxLen; len++)
                    {
                        var slice = tokens.GetRange(i, len);
                        var phraseKey = string.Join(' ', slice.Select(t => t.Normalized));
                        if (phraseKey.Length is < 4 or > 160) continue;
                        if (slice.All(t => StopWords.Contains(t.Normalized))) continue;

                        var rawStart = slice[0].StartSec;
                        var rawEnd = slice[^1].EndSec;
                        var (paddedStart, paddedEnd) = ClampWithPadding(rawStart, rawEnd, note.DurationSec);
                        var rawText = string.Join(' ', slice.Select(t => t.Raw));

                        var take = new PhraseTake(
                            NoteId: note.Id,
                            AudioPath: note.AudioPath,
                            StartSec: paddedStart,
                            EndSec: paddedEnd,
                            NoteDurationSec: note.DurationSec,
                            HasWordTimestamps: note.Words is { Count: > 0 },
                            RawText: rawText,
                            CreatedAt: note.CreatedAt);

                        if (!phraseOccurrences.TryGetValue(phraseKey, out var byNote))
                        {
                            byNote = new Dictionary<Guid, PhraseTake>();
                            phraseOccurrences[phraseKey] = byNote;
                        }

                        if (!byNote.TryGetValue(note.Id, out var existing) || ScoreTake(take) > ScoreTake(existing))
                        {
                            byNote[note.Id] = take;
                        }
                    }
                }
            }

            var speakerCandidates = new List<RepeatedPhraseCandidate>();
            foreach (var (phraseKey, byNote) in phraseOccurrences)
            {
                if (byNote.Count < minCount) continue;

                var bestTake = byNote.Values.OrderByDescending(ScoreTake).First();
                var noteIds = new HashSet<Guid>(byNote.Keys);
                var responseSnippets = new List<string>();
                var elicitedCount = 0;

                foreach (var noteId in noteIds)
                {
                    if (responsesByNoteId.TryGetValue(noteId, out var snippets) && snippets.Count > 0)
                    {
                        elicitedCount++;
                        foreach (var s in snippets)
                        {
                            if (responseSnippets.Count < 3) responseSnippets.Add(s);
                        }
                    }
                }

                speakerCandidates.Add(new RepeatedPhraseCandidate(
                    SpeakerId: speakerId,
                    PhraseKey: phraseKey,
                    SampleText: bestTake.RawText,
                    DistinctNoteCount: byNote.Count,
                    ElicitedResponseCount: elicitedCount,
                    ResponseSnippets: responseSnippets,
                    BestTake: bestTake,
                    NoteIds: noteIds));
            }

            // Drop shorter sub-phrases completely subsumed by a longer phrase with at least as many occurrences.
            var pruned = PruneSubsumedPhrases(speakerCandidates);
            results.AddRange(pruned);
        }

        return results;
    }

    public static (double StartSec, double EndSec) ClampWithPadding(
        double startSec,
        double endSec,
        float durationSec)
    {
        var maxDur = durationSec > 0 ? durationSec : Math.Max(endSec + PadAfterSec, 1.0);
        var clampedStart = Math.Clamp(startSec - PadBeforeSec, 0.0, maxDur);
        var clampedEnd = Math.Clamp(endSec + PadAfterSec, Math.Min(clampedStart + 0.25, maxDur), maxDur);
        return (Math.Round(clampedStart, 3), Math.Round(clampedEnd, 3));
    }

    private static List<RepeatedPhraseCandidate> PruneSubsumedPhrases(List<RepeatedPhraseCandidate> candidates)
    {
        var ordered = candidates
            .OrderByDescending(c => c.PhraseKey.Length)
            .ThenByDescending(c => c.DistinctNoteCount)
            .ToList();

        var kept = new List<RepeatedPhraseCandidate>();
        foreach (var candidate in ordered)
        {
            var paddedCandidate = $" {candidate.PhraseKey} ";
            var isSubsumed = kept.Any(longer =>
                $" {longer.PhraseKey} ".Contains(paddedCandidate, StringComparison.Ordinal) &&
                longer.DistinctNoteCount >= candidate.DistinctNoteCount &&
                candidate.NoteIds.IsSubsetOf(longer.NoteIds));

            if (!isSubsumed)
            {
                kept.Add(candidate);
            }
        }

        return kept
            .OrderByDescending(c => c.DistinctNoteCount)
            .ThenByDescending(c => c.ElicitedResponseCount)
            .Take(25)
            .ToList();
    }

    private static Dictionary<Guid, List<string>> BuildResponseMap(List<VoiceNote> orderedNotes)
    {
        var map = new Dictionary<Guid, List<string>>();
        for (var i = 0; i < orderedNotes.Count; i++)
        {
            var current = orderedNotes[i];
            var responses = new List<string>();

            for (var j = i + 1; j < orderedNotes.Count; j++)
            {
                var next = orderedNotes[j];
                if (next.SenderId == current.SenderId) continue;

                var isDirectReply = next.ReplyToId == current.Id;
                var withinWindow = (next.CreatedAt - current.CreatedAt) <= TimeSpan.FromMinutes(3);
                if (!isDirectReply && !withinWindow) break;

                var text = (next.AsSpoken ?? next.Transcript ?? string.Empty).Trim();
                if (!string.IsNullOrWhiteSpace(text))
                {
                    responses.Add(text.Length > 100 ? text[..100] + "..." : text);
                }

                if (responses.Count >= 3) break;
            }

            if (responses.Count > 0) map[current.Id] = responses;
        }

        return map;
    }

    private static List<TimedToken> ExtractTimedTokens(VoiceNote note)
    {
        var result = new List<TimedToken>();

        if (note.Words is { Count: > 0 })
        {
            foreach (var word in note.Words)
            {
                var parts = word.Text.Split(' ', StringSplitOptions.RemoveEmptyEntries);
                if (parts.Length == 0) continue;

                var span = Math.Max(0.05, word.End - word.Start);
                var step = span / parts.Length;
                for (var idx = 0; idx < parts.Length; idx++)
                {
                    var norm = Normalize(parts[idx]);
                    if (norm.Length == 0) continue;
                    var s = word.Start + idx * step;
                    var e = s + step;
                    result.Add(new TimedToken(parts[idx].Trim(), norm, s, e));
                }
            }

            if (result.Count > 0) return result;
        }

        var fallbackText = !string.IsNullOrWhiteSpace(note.Transcript) ? note.Transcript : note.AsSpoken;
        if (string.IsNullOrWhiteSpace(fallbackText)) return result;

        var rawWords = fallbackText.Split([' ', '\t', '\r', '\n'], StringSplitOptions.RemoveEmptyEntries);
        if (rawWords.Length == 0) return result;

        var totalDur = note.DurationSec > 0 ? note.DurationSec : rawWords.Length * 0.4;
        var wordDur = totalDur / rawWords.Length;
        for (var i = 0; i < rawWords.Length; i++)
        {
            var norm = Normalize(rawWords[i]);
            if (norm.Length == 0) continue;
            result.Add(new TimedToken(rawWords[i].Trim(), norm, i * wordDur, (i + 1) * wordDur));
        }

        return result;
    }

    private static double ScoreTake(PhraseTake take)
    {
        var score = 0.0;
        if (take.HasWordTimestamps) score += 10.0;

        var clipDur = take.EndSec - take.StartSec;
        if (clipDur is >= 0.4 and <= 4.5) score += 4.0;
        else if (clipDur is >= 0.25 and <= 6.5) score += 2.0;

        // Slightly prefer more recent takes on tie.
        score += Math.Clamp((take.CreatedAt - DateTimeOffset.UnixEpoch).TotalDays / 100_000.0, 0.0, 1.0);
        return score;
    }

    private sealed record TimedToken(string Raw, string Normalized, double StartSec, double EndSec);
}
