namespace Crib.Api.Services;

// Sarvam's text endpoints take about 1000 characters at a time.
public static class SarvamText
{
    private const int MaxLength = 900;

    // Cut long text at the end of a sentence where possible, otherwise between words.
    public static IEnumerable<string> Split(string text)
    {
        var rest = text.Trim();
        while (rest.Length > MaxLength)
        {
            var cut = rest.LastIndexOfAny(['.', '?', '!', '।', '۔', '؟', '᱾', '꯫'], MaxLength - 1) + 1;
            if (cut < MaxLength / 2) cut = rest.LastIndexOf(' ', MaxLength - 1);
            if (cut <= 0) cut = MaxLength;
            yield return rest[..cut].Trim();
            rest = rest[cut..].Trim();
        }
        if (rest.Length > 0) yield return rest;
    }
}
