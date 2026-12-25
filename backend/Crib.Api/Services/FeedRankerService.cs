using Crib.Api.Models;

namespace Crib.Api.Services;

public sealed class FeedRankerService
{
    public FeedRankResponse Rank(FeedRankRequest request)
    {
        var now = request.Now ?? DateTimeOffset.UtcNow;
        var maxItems = Math.Clamp(request.MaxItems, 1, 20);
        var memorySlots = Math.Clamp(request.MemorySlots, 0, Math.Min(3, maxItems));
        var roomAffinities = request.RoomAffinities ?? new Dictionary<string, double>();
        var speakerAffinities = request.SpeakerAffinities ?? new Dictionary<string, double>();

        var usedIds = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var memories = new List<RankedFeedItem>();

        // 1. Reserve "On this day" memory slots (same calendar day in a past year, or throwback > 30 days)
        if (memorySlots > 0)
        {
            var onThisDay = request.Candidates
                .Where(c => c.CreatedAt.Month == now.Month && c.CreatedAt.Day == now.Day && c.CreatedAt.Year < now.Year)
                .OrderByDescending(c => (c.HighlightScore ?? c.EnergyScore ?? 0.5) + GetAffinity(c, roomAffinities, speakerAffinities))
                .ToList();

            var throwbacks = onThisDay.Count >= memorySlots
                ? onThisDay
                : onThisDay.Concat(
                    request.Candidates
                        .Where(c => !onThisDay.Contains(c) && (now - c.CreatedAt).TotalDays >= 30)
                        .OrderByDescending(c => (c.HighlightScore ?? c.EnergyScore ?? 0.5) + GetAffinity(c, roomAffinities, speakerAffinities)))
                    .ToList();

            foreach (var mem in throwbacks.Take(memorySlots))
            {
                var yearsAgo = now.Year - mem.CreatedAt.Year;
                var reason = (mem.CreatedAt.Month == now.Month && mem.CreatedAt.Day == now.Day && yearsAgo > 0)
                    ? $"On this day {yearsAgo} year{(yearsAgo == 1 ? "" : "s")} ago"
                    : "Throwback memory from your circle";

                var score = Math.Round(0.85 + 0.15 * (mem.HighlightScore ?? mem.EnergyScore ?? 0.5), 3);
                memories.Add(new RankedFeedItem(mem, "on_this_day", score, reason));
                usedIds.Add(mem.Id);
            }
        }

        // 2. Score all remaining candidates (unheard notes + clips)
        var scoredPool = request.Candidates
            .Where(c => !usedIds.Contains(c.Id))
            .Select(c => ScoreCandidate(c, now, roomAffinities, speakerAffinities))
            .OrderByDescending(x => x.Score)
            .ToList();

        // 3. Assemble finite deck with diversity cap (max 2 consecutive items from the same room)
        var mainSlots = maxItems - memories.Count;
        var selectedMain = new List<RankedFeedItem>(mainSlots);

        while (selectedMain.Count < mainSlots && scoredPool.Count > 0)
        {
            var blockedRoom = selectedMain.Count >= 2 &&
                              selectedMain[^1].Item.RoomId == selectedMain[^2].Item.RoomId
                ? selectedMain[^1].Item.RoomId
                : null;

            var pickIndex = blockedRoom is null
                ? 0
                : scoredPool.FindIndex(x => !string.Equals(x.Item.RoomId, blockedRoom, StringComparison.OrdinalIgnoreCase));

            if (pickIndex < 0)
            {
                pickIndex = 0; // Fallback if all remaining items are from the same room
            }

            selectedMain.Add(scoredPool[pickIndex]);
            scoredPool.RemoveAt(pickIndex);
        }

        // Interleave memories nicely (put first memory at index 2 if deck is big enough, rest near the end)
        var finalDeck = new List<RankedFeedItem>(selectedMain);
        if (memories.Count > 0)
        {
            var firstInsert = Math.Min(2, finalDeck.Count);
            finalDeck.Insert(firstInsert, memories[0]);
            for (var i = 1; i < memories.Count; i++)
            {
                finalDeck.Add(memories[i]);
            }
        }

        return new FeedRankResponse(
            UserId: request.UserId,
            Items: finalDeck,
            TotalCandidates: request.Candidates.Count,
            IsFinite: true,
            EndMessage: "You're all caught up with your circle."
        );
    }

    private static RankedFeedItem ScoreCandidate(
        FeedCandidateItem item,
        DateTimeOffset now,
        Dictionary<string, double> roomAffinities,
        Dictionary<string, double> speakerAffinities)
    {
        var ageHours = Math.Max(0, (now - item.CreatedAt).TotalHours);
        var recency = Math.Exp(-ageHours / 36.0); // ~36h decay constant
        var unheardBoost = item.IsHeard ? 0.0 : 0.40;
        var affinity = GetAffinity(item, roomAffinities, speakerAffinities);
        var energy = Math.Clamp(item.HighlightScore ?? item.EnergyScore ?? 0.5, 0.0, 1.0);
        var isClip = string.Equals(item.Type, "clip", StringComparison.OrdinalIgnoreCase);
        var clipBonus = isClip ? 0.12 : 0.0;

        var total = Math.Round(unheardBoost + (0.28 * recency) + (0.20 * affinity) + (0.22 * energy) + clipBonus, 3);

        var slotType = isClip ? "highlight_clip" : (!item.IsHeard ? "unheard_note" : "catchup");
        var reason = (isClip, item.IsHeard) switch
        {
            (true, false) => "New highlight clip from a live session",
            (true, true) => "Top highlight clip worth replaying",
            (false, false) => "Unheard voice note from your circle",
            (false, true) => "Recent voice note"
        };

        return new RankedFeedItem(item, slotType, total, reason);
    }

    private static double GetAffinity(
        FeedCandidateItem item,
        Dictionary<string, double> roomAffinities,
        Dictionary<string, double> speakerAffinities)
    {
        var roomAff = roomAffinities.TryGetValue(item.RoomId, out var r) ? Math.Clamp(r, 0.0, 1.0) : 0.5;
        var speakerAff = item.SpeakerIds.Count > 0
            ? item.SpeakerIds.Max(id => speakerAffinities.TryGetValue(id, out var s) ? Math.Clamp(s, 0.0, 1.0) : 0.5)
            : 0.5;
        return (roomAff + speakerAff) / 2.0;
    }
}
