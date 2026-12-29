namespace Crib.Api.Services;

// Which Sarvam model handles which language.
public static class SarvamLanguages
{
    // Mayura translates these in a casual style, and Sarvam can also write them in English letters.
    private static readonly HashSet<string> Mayura =
        ["en-IN", "hi-IN", "bn-IN", "mr-IN", "te-IN", "ta-IN", "gu-IN", "kn-IN", "ml-IN", "od-IN", "pa-IN"];

    // Only Sarvam Translate knows these. It is formal, and writes them in their own script only.
    private static readonly HashSet<string> SarvamTranslateOnly =
        ["ur-IN", "as-IN", "mai-IN", "sat-IN", "ks-IN", "ne-IN", "sd-IN", "doi-IN", "kok-IN", "mni-IN", "brx-IN", "sa-IN"];

    public static bool HasEnglishLetters(string code) => Mayura.Contains(code);

    // Both languages have to be ones Mayura knows. With no source language, Mayura detects it.
    public static bool MayuraCanTranslate(string? source, string target) =>
        Mayura.Contains(target) && (string.IsNullOrWhiteSpace(source) || source == "auto" || Mayura.Contains(source));

    // "ta-IN" is Tamil in its own script. "ta-Latn-IN" is Tamil in English letters.
    // False if it is not something we can write.
    public static bool TryParseChoice(string choice, out string target, out bool inEnglishLetters)
    {
        inEnglishLetters = choice.Contains("-Latn-", StringComparison.Ordinal);
        target = choice.Replace("-Latn-", "-");
        return inEnglishLetters
            ? target != "en-IN" && HasEnglishLetters(target)
            : Mayura.Contains(target) || SarvamTranslateOnly.Contains(target);
    }
}
