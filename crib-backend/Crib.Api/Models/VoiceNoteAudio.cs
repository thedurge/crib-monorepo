namespace Crib.Api.Models;

// The recordings browsers make. The bucket accepts the same three types.
public static class VoiceNoteAudio
{
    private static readonly Dictionary<string, string> Extensions = new()
    {
        ["audio/webm"] = "webm",
        ["audio/mp4"] = "mp4",
        ["audio/ogg"] = "ogg",
    };

    public static string? ExtensionOf(string contentType) => Extensions.GetValueOrDefault(contentType);

    public static string ContentTypeOf(string path) =>
        Extensions.First(pair => path.EndsWith($".{pair.Value}", StringComparison.Ordinal)).Key;
}
