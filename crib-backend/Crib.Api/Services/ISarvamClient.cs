using Crib.Api.Models;

namespace Crib.Api.Services;

public interface ISarvamClient
{
    Task<TranscribeResponse> TranscribeAsync(
        Stream audioStream,
        string fileName,
        string contentType,
        string? languageCode = null,
        CancellationToken cancellationToken = default);

    Task<BatchTranscribeResponse> TranscribeBatchAsync(
        Stream audioStream,
        string fileName,
        string contentType,
        string? languageCode = null,
        bool withDiarization = true,
        int? numSpeakers = null,
        CancellationToken cancellationToken = default);

    Task<TranslateResponse> TranslateAsync(
        TranslateRequest request,
        CancellationToken cancellationToken = default);

    // The same words in English letters: "நான் வரேன்" becomes "naan varen".
    Task<string> RomanizeAsync(
        string text,
        string? languageCode,
        CancellationToken cancellationToken = default);

    Task<ClipSelectionResponse> SelectClipsAsync(
        ClipSelectionRequest request,
        CancellationToken cancellationToken = default);

    Task<VibeTagResponse> TagVibeAsync(
        VibeTagRequest request,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<float[]>> EmbedAsync(
        IReadOnlyList<string> inputs,
        CancellationToken cancellationToken = default);
}