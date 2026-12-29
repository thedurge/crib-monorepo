namespace Crib.Api.Models;

public sealed class SarvamOptions
{
    public const string SectionName = "Sarvam";

    public string ApiKey { get; set; } = string.Empty;
    public string BaseUrl { get; set; } = "https://api.sarvam.ai";
    public string SttModel { get; set; } = "saaras:v4";
    public string TranslateModel { get; set; } = "mayura:v1";
    // For the languages that TranslateModel does not know.
    public string TranslateFallbackModel { get; set; } = "sarvam-translate:v1";
    public string LlmModel { get; set; } = "sarvam-105b";
    public string PrismModel { get; set; } = "sarvam-prism";
    public string EmbeddingModel { get; set; } = "embeddinggemma-2";
}