using System.Text.RegularExpressions;
using Crib.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace Crib.Api.Services;

public sealed record RoomSearchResultDto(
    Guid Id,
    string Kind, // "voice-note" or "memory"
    Guid SenderId,
    string? Title,
    DateTimeOffset CreatedAt,
    float DurationSec,
    double Score,
    string Snippet,
    IReadOnlyList<string> MatchedPhrases,
    string? LanguageCode,
    string? Vibe
);

public sealed record RoomSearchResponseDto(
    string Query,
    IReadOnlyList<RoomSearchResultDto> Results
);

public sealed partial class RoomSearchService(
    CribDbContext db,
    ISarvamClient sarvam,
    ILogger<RoomSearchService> logger)
{
    private const double MinSemanticScore = 0.24;
    private const int EmbedBatchSize = 32;

    public static string BuildVoiceNoteDocument(string? transcript, string? asSpoken)
    {
        var primary = transcript?.Trim() ?? string.Empty;
        var roman = asSpoken?.Trim() ?? string.Empty;
        if (string.IsNullOrWhiteSpace(primary) && string.IsNullOrWhiteSpace(roman))
            return string.Empty;

        var body = string.IsNullOrWhiteSpace(roman) || string.Equals(primary, roman, StringComparison.OrdinalIgnoreCase)
            ? (string.IsNullOrWhiteSpace(primary) ? roman : primary)
            : $"{primary} ({roman})";

        return $"title: none | text: {Truncate(body, 4000)}";
    }

    public static string BuildClipDocument(CallClip clip)
    {
        var title = clip.Title?.Trim() ?? string.Empty;
        var reason = clip.Reason?.Trim() ?? string.Empty;
        var segTexts = clip.Segments
            .Select(s => s.AsSpoken?.Trim())
            .Where(t => !string.IsNullOrWhiteSpace(t));
        var body = string.Join(" ", new[] { reason }.Concat(segTexts!).Where(s => !string.IsNullOrWhiteSpace(s)));

        if (string.IsNullOrWhiteSpace(title) && string.IsNullOrWhiteSpace(body))
            return string.Empty;

        var safeTitle = string.IsNullOrWhiteSpace(title) ? "none" : title;
        return $"title: {safeTitle} | text: {Truncate(body, 4000)}";
    }

    public async Task<RoomSearchResponseDto> SearchRoomAsync(
        Guid roomId,
        string rawQuery,
        int limit = 15,
        CancellationToken ct = default)
    {
        var query = rawQuery.Trim();
        if (query.Length < 2)
            return new RoomSearchResponseDto(query, []);

        var take = Math.Clamp(limit, 1, 30);

        // 1. Load voice notes and shared/room memories for this room.
        var notes = await db.VoiceNotes
            .Where(n => n.RoomId == roomId && n.Status == VoiceNoteStatus.Done)
            .OrderByDescending(n => n.CreatedAt)
            .ToListAsync(ct);

        var clips = await db.CallClips
            .Include(c => c.SavedInRooms)
            .Where(c => c.SavedInRooms.Any(s => s.RoomId == roomId))
            .OrderByDescending(c => c.CreatedAt)
            .ToListAsync(ct);

        // 2. Backfill any missing embeddings in Supabase DB so older notes & memories are searchable.
        await BackfillEmbeddingsAsync(notes, clips, ct);

        // 3. Embed the search query with EmbeddingGemma 2 retrieval prefix.
        var queryVectors = await sarvam.EmbedAsync([$"task: search result | query: {query}"], ct);
        if (queryVectors.Count == 0 || queryVectors[0].Length == 0)
            return new RoomSearchResponseDto(query, []);
        var queryVec = queryVectors[0];

        var queryTokens = TokenizeQuery(query);
        var candidates = new List<ScoredCandidate>();

        foreach (var note in notes)
        {
            var displayText = !string.IsNullOrWhiteSpace(note.Transcript)
                ? note.Transcript.Trim()
                : note.AsSpoken?.Trim() ?? string.Empty;
            if (string.IsNullOrWhiteSpace(displayText)) continue;

            var semantic = note.Embedding is { Length: > 0 } ? CosineSimilarity(queryVec, note.Embedding) : 0.0;
            var lexical = LexicalBoost(query, queryTokens, displayText, note.AsSpoken);
            var combined = semantic + lexical;

            if (semantic >= MinSemanticScore || lexical > 0)
            {
                candidates.Add(new ScoredCandidate(
                    Id: note.Id,
                    Kind: "voice-note",
                    SenderId: note.SenderId,
                    Title: null,
                    CreatedAt: note.CreatedAt,
                    DurationSec: note.DurationSec,
                    Score: combined,
                    DisplayText: displayText,
                    SecondaryText: note.AsSpoken,
                    LanguageCode: note.LanguageCode,
                    Vibe: null));
            }
        }

        foreach (var clip in clips)
        {
            var segText = string.Join(" ", clip.Segments
                .Select(s => s.AsSpoken?.Trim())
                .Where(t => !string.IsNullOrWhiteSpace(t)));
            var displayText = !string.IsNullOrWhiteSpace(segText) ? segText : clip.Reason?.Trim() ?? clip.Title;
            if (string.IsNullOrWhiteSpace(displayText)) continue;

            var semantic = clip.Embedding is { Length: > 0 } ? CosineSimilarity(queryVec, clip.Embedding) : 0.0;
            var lexical = LexicalBoost(query, queryTokens, displayText, clip.Title);
            var combined = semantic + lexical;

            if (semantic >= MinSemanticScore || lexical > 0)
            {
                var primarySender = clip.Segments.FirstOrDefault()?.SenderId
                    ?? (clip.SpeakerIds.Length > 0 ? clip.SpeakerIds[0] : Guid.Empty);
                var duration = (float)Math.Max(1, clip.EndSec - clip.StartSec);

                candidates.Add(new ScoredCandidate(
                    Id: clip.Id,
                    Kind: "memory",
                    SenderId: primarySender,
                    Title: clip.Title,
                    CreatedAt: clip.CreatedAt,
                    DurationSec: duration,
                    Score: combined,
                    DisplayText: displayText,
                    SecondaryText: clip.Title,
                    LanguageCode: clip.Segments.FirstOrDefault()?.LanguageCode,
                    Vibe: clip.Vibe));
            }
        }

        var top = candidates
            .OrderByDescending(c => c.Score)
            .ThenByDescending(c => c.CreatedAt)
            .Take(take)
            .ToList();

        if (top.Count == 0)
            return new RoomSearchResponseDto(query, []);

        // 4. Find semantically matching phrases and build focused snippets in one batched embed call.
        var results = await BuildHighlightedResultsAsync(top, query, queryTokens, queryVec, ct);
        return new RoomSearchResponseDto(query, results);
    }

    private async Task BackfillEmbeddingsAsync(List<VoiceNote> notes, List<CallClip> clips, CancellationToken ct)
    {
        var missingNotes = notes
            .Where(n => n.Embedding is null or { Length: 0 })
            .Select(n => (Note: n, Doc: BuildVoiceNoteDocument(n.Transcript, n.AsSpoken)))
            .Where(x => !string.IsNullOrWhiteSpace(x.Doc))
            .ToList();

        var missingClips = clips
            .Where(c => c.Embedding is null or { Length: 0 })
            .Select(c => (Clip: c, Doc: BuildClipDocument(c)))
            .Where(x => !string.IsNullOrWhiteSpace(x.Doc))
            .ToList();

        if (missingNotes.Count == 0 && missingClips.Count == 0) return;

        var changed = false;

        for (var i = 0; i < missingNotes.Count; i += EmbedBatchSize)
        {
            var batch = missingNotes.Skip(i).Take(EmbedBatchSize).ToList();
            try
            {
                var vectors = await sarvam.EmbedAsync([.. batch.Select(b => b.Doc)], ct);
                for (var j = 0; j < batch.Count && j < vectors.Count; j++)
                {
                    if (vectors[j].Length > 0)
                    {
                        batch[j].Note.Embedding = vectors[j];
                        changed = true;
                    }
                }
            }
            catch (Exception ex)
            {
                logger.LogWarning(ex, "Backfilling voice note embeddings failed for batch at {Offset}.", i);
            }
        }

        for (var i = 0; i < missingClips.Count; i += EmbedBatchSize)
        {
            var batch = missingClips.Skip(i).Take(EmbedBatchSize).ToList();
            try
            {
                var vectors = await sarvam.EmbedAsync([.. batch.Select(b => b.Doc)], ct);
                for (var j = 0; j < batch.Count && j < vectors.Count; j++)
                {
                    if (vectors[j].Length > 0)
                    {
                        batch[j].Clip.Embedding = vectors[j];
                        changed = true;
                    }
                }
            }
            catch (Exception ex)
            {
                logger.LogWarning(ex, "Backfilling clip embeddings failed for batch at {Offset}.", i);
            }
        }

        if (changed)
        {
            await db.SaveChangesAsync(ct);
        }
    }

    private async Task<List<RoomSearchResultDto>> BuildHighlightedResultsAsync(
        List<ScoredCandidate> top,
        string query,
        List<string> queryTokens,
        float[] queryVec,
        CancellationToken ct)
    {
        // Split each candidate's display text into short phrases (4-7 words or clause boundaries)
        // so we can highlight the exact semantically matching phrase even across languages.
        var perCandidatePhrases = top.Select(c => SplitIntoPhrases(c.DisplayText)).ToList();

        // Collect all phrases into one batched embedding call (capped to keep latency low).
        var allPhrases = new List<(int CandidateIdx, string Phrase)>();
        for (var i = 0; i < perCandidatePhrases.Count; i++)
        {
            foreach (var p in perCandidatePhrases[i].Take(8))
            {
                allPhrases.Add((i, p));
            }
        }

        var phraseScores = new Dictionary<(int CandidateIdx, string Phrase), double>();
        if (allPhrases.Count > 0)
        {
            try
            {
                var inputs = allPhrases.Select(x => $"title: none | text: {x.Phrase}").ToList();
                var vectors = await sarvam.EmbedAsync(inputs, ct);
                for (var k = 0; k < allPhrases.Count && k < vectors.Count; k++)
                {
                    phraseScores[allPhrases[k]] = CosineSimilarity(queryVec, vectors[k]);
                }
            }
            catch (Exception ex)
            {
                logger.LogWarning(ex, "Phrase-level semantic highlighting failed; falling back to lexical highlights.");
            }
        }

        var results = new List<RoomSearchResultDto>(top.Count);
        for (var i = 0; i < top.Count; i++)
        {
            var c = top[i];
            var phrases = perCandidatePhrases[i];
            var matched = new List<string>();

            // 1. Direct lexical matches in DisplayText (exact query or query tokens >= 3 chars).
            if (c.DisplayText.Contains(query, StringComparison.OrdinalIgnoreCase))
            {
                matched.Add(ExtractOriginalSubstring(c.DisplayText, query));
            }
            else
            {
                foreach (var token in queryTokens)
                {
                    if (token.Length >= 3 && c.DisplayText.Contains(token, StringComparison.OrdinalIgnoreCase))
                    {
                        var orig = ExtractOriginalSubstring(c.DisplayText, token);
                        if (!matched.Any(m => string.Equals(m, orig, StringComparison.OrdinalIgnoreCase)))
                            matched.Add(orig);
                    }
                }
            }

            // 2. Semantic phrase match from EmbeddingGemma 2 (crucial for cross-lingual & paraphrase matches).
            string? bestSemanticPhrase = null;
            double bestPhraseScore = double.NegativeInfinity;
            foreach (var p in phrases)
            {
                if (phraseScores.TryGetValue((i, p), out var s) && s > bestPhraseScore)
                {
                    bestPhraseScore = s;
                    bestSemanticPhrase = p;
                }
            }

            if (bestSemanticPhrase is not null && (matched.Count == 0 || bestPhraseScore >= 0.35))
            {
                if (!matched.Any(m => bestSemanticPhrase.Contains(m, StringComparison.OrdinalIgnoreCase)
                                   || m.Contains(bestSemanticPhrase, StringComparison.OrdinalIgnoreCase)))
                {
                    matched.Insert(0, bestSemanticPhrase);
                }
            }

            // 3. Build a clean ~150-char snippet centered on the first matched phrase.
            var anchor = matched.FirstOrDefault() ?? bestSemanticPhrase;
            var snippet = BuildSnippet(c.DisplayText, anchor, maxLen: 150);

            // Keep only matched phrases that actually appear in the final snippet.
            var visibleMatches = matched
                .Where(m => !string.IsNullOrWhiteSpace(m) && snippet.Contains(m, StringComparison.OrdinalIgnoreCase))
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .Take(4)
                .ToList();

            results.Add(new RoomSearchResultDto(
                Id: c.Id,
                Kind: c.Kind,
                SenderId: c.SenderId,
                Title: c.Title,
                CreatedAt: c.CreatedAt,
                DurationSec: c.DurationSec,
                Score: Math.Round(c.Score, 4),
                Snippet: snippet,
                MatchedPhrases: visibleMatches,
                LanguageCode: c.LanguageCode,
                Vibe: c.Vibe));
        }

        return results;
    }

    private static double CosineSimilarity(float[] a, float[] b)
    {
        var len = Math.Min(a.Length, b.Length);
        if (len == 0) return 0;

        double dot = 0, normA = 0, normB = 0;
        for (var i = 0; i < len; i++)
        {
            dot += a[i] * b[i];
            normA += a[i] * a[i];
            normB += b[i] * b[i];
        }

        var denom = Math.Sqrt(normA) * Math.Sqrt(normB);
        return denom > 1e-9 ? dot / denom : 0;
    }

    private static double LexicalBoost(string query, List<string> tokens, string primary, string? secondary)
    {
        double boost = 0;
        if (primary.Contains(query, StringComparison.OrdinalIgnoreCase) ||
            (secondary is not null && secondary.Contains(query, StringComparison.OrdinalIgnoreCase)))
        {
            boost += 0.18;
        }
        else if (tokens.Count > 0)
        {
            var hits = tokens.Count(t =>
                t.Length >= 3 && (
                    primary.Contains(t, StringComparison.OrdinalIgnoreCase) ||
                    (secondary is not null && secondary.Contains(t, StringComparison.OrdinalIgnoreCase))));
            if (hits > 0)
            {
                boost += 0.12 * ((double)hits / tokens.Count);
            }
        }
        return boost;
    }

    private static List<string> TokenizeQuery(string query) =>
        [.. WhitespaceOrPunctRegex().Split(query)
            .Select(t => t.Trim())
            .Where(t => t.Length >= 2)
            .Distinct(StringComparer.OrdinalIgnoreCase)];

    private static List<string> SplitIntoPhrases(string text)
    {
        var phrases = new List<string>();
        var clauses = ClauseSplitRegex().Split(text)
            .Select(s => s.Trim())
            .Where(s => s.Length >= 3);

        foreach (var clause in clauses)
        {
            var words = clause.Split(' ', StringSplitOptions.RemoveEmptyEntries);
            if (words.Length <= 7)
            {
                phrases.Add(clause);
            }
            else
            {
                // Chunk long clauses into 5-word windows so highlights stay tight and readable.
                for (var i = 0; i < words.Length; i += 5)
                {
                    var chunk = string.Join(' ', words.Skip(i).Take(5));
                    if (chunk.Length >= 3) phrases.Add(chunk);
                }
            }
        }

        return phrases;
    }

    private static string ExtractOriginalSubstring(string source, string term)
    {
        var idx = source.IndexOf(term, StringComparison.OrdinalIgnoreCase);
        return idx >= 0 ? source.Substring(idx, term.Length) : term;
    }

    private static string BuildSnippet(string text, string? anchor, int maxLen)
    {
        if (text.Length <= maxLen) return text;

        var start = 0;
        if (!string.IsNullOrWhiteSpace(anchor))
        {
            var idx = text.IndexOf(anchor, StringComparison.OrdinalIgnoreCase);
            if (idx >= 0)
            {
                var idealStart = Math.Max(0, idx - (maxLen - anchor.Length) / 2);
                start = Math.Min(idealStart, Math.Max(0, text.Length - maxLen));
            }
        }

        // Snap start to a word boundary if not at beginning.
        if (start > 0)
        {
            var space = text.IndexOf(' ', start);
            if (space > 0 && space - start < 20) start = space + 1;
        }

        var end = Math.Min(text.Length, start + maxLen);
        if (end < text.Length)
        {
            var lastSpace = text.LastIndexOf(' ', end);
            if (lastSpace > start + maxLen / 2) end = lastSpace;
        }

        var slice = text[start..end].Trim();
        if (start > 0) slice = "…" + slice;
        if (end < text.Length) slice += "…";
        return slice;
    }

    private static string Truncate(string text, int maxLen) =>
        text.Length <= maxLen ? text : text[..maxLen];

    [GeneratedRegex(@"[\s,.;:!?()\[\]""'—–\-]+")]
    private static partial Regex WhitespaceOrPunctRegex();

    [GeneratedRegex(@"(?<=[.!?।,;\n])\s+")]
    private static partial Regex ClauseSplitRegex();

    private sealed record ScoredCandidate(
        Guid Id,
        string Kind,
        Guid SenderId,
        string? Title,
        DateTimeOffset CreatedAt,
        float DurationSec,
        double Score,
        string DisplayText,
        string? SecondaryText,
        string? LanguageCode,
        string? Vibe);
}
