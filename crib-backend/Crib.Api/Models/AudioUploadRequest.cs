
using Microsoft.AspNetCore.Http;

namespace Crib.Api.Models;

public class AudioUploadRequest
{
    public IFormFile? File { get; set; }
    public string? LanguageCode { get; set; }
}

public class BatchAudioUploadRequest : AudioUploadRequest
{
    public int? NumSpeakers { get; set; }
}

public class SessionProcessRequest : AudioUploadRequest
{
    public int MaxClips { get; set; } = 3;
}

public class VoiceNoteUploadRequest
{
    public IFormFile? File { get; set; }
    public string? SourceLanguageCode { get; set; }
    public string? TargetLanguageCode { get; set; }
}
