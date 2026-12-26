using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Serialization;

namespace Crib.Api.Services;

// Talks to our private buckets with the server's secret key.
// Audio never passes through this API on its way in or out: browsers get short-lived links instead.
public class SupabaseStorage(HttpClient http, IConfiguration config)
{
    public const string Bucket = "voice-notes";
    private readonly string _baseUrl = $"{config["Supabase:Url"]?.TrimEnd('/')}/storage/v1";
    private readonly string? _secretKey = config["Supabase:SecretKey"];

    public bool IsConfigured => !string.IsNullOrWhiteSpace(_secretKey);

    // A one-time token that lets a browser upload exactly one file, to exactly this path.
    public async Task<string> CreateUploadTokenAsync(string path, CancellationToken ct)
    {
        using var response = await SendAsync(HttpMethod.Post, $"object/upload/sign/{Bucket}/{path}", new { }, ct);
        await EnsureOkAsync(response, ct);
        var body = await response.Content.ReadFromJsonAsync<UploadLink>(ct);
        var query = body?.Url?.Split('?', 2).ElementAtOrDefault(1) ?? "";
        return Microsoft.AspNetCore.WebUtilities.QueryHelpers.ParseQuery(query)["token"].ToString() is { Length: > 0 } token
            ? token
            : throw new StorageException("Storage did not return an upload token.");
    }

    public async Task<bool> ExistsAsync(string path, CancellationToken ct)
    {
        using var response = await SendAsync(HttpMethod.Get, $"object/info/{Bucket}/{path}", null, ct);
        // Storage answers a missing file with 400 or 404, depending on its version.
        if (response.StatusCode is HttpStatusCode.NotFound or HttpStatusCode.BadRequest) return false;
        await EnsureOkAsync(response, ct);
        return true;
    }

    // Private links for many files in one request. Files that are gone are left out.
    public async Task<Dictionary<string, string>> CreateLinksAsync(
        IReadOnlyCollection<string> paths, TimeSpan lifetime, CancellationToken ct, string bucket = Bucket)
    {
        if (paths.Count == 0) return [];
        using var response = await SendAsync(
            HttpMethod.Post, $"object/sign/{bucket}", new { expiresIn = (int)lifetime.TotalSeconds, paths }, ct);
        await EnsureOkAsync(response, ct);
        var links = await response.Content.ReadFromJsonAsync<List<SignedLink>>(ct) ?? [];
        return links
            .Where(link => link.Path is not null && link.SignedUrl is not null)
            .ToDictionary(link => link.Path!, link => _baseUrl + link.SignedUrl);
    }

    public async Task<MemoryStream> DownloadAsync(string path, CancellationToken ct)
    {
        using var response = await SendAsync(HttpMethod.Get, $"object/{Bucket}/{path}", null, ct);
        await EnsureOkAsync(response, ct);
        var audio = new MemoryStream();
        await response.Content.CopyToAsync(audio, ct);
        audio.Position = 0;
        return audio;
    }

    public async Task UploadAsync(string bucket, string path, byte[] file, string contentType, CancellationToken ct)
    {
        var content = new ByteArrayContent(file);
        content.Headers.ContentType = new(contentType);
        using var response = await SendAsync(HttpMethod.Post, $"object/{bucket}/{path}", content, ct);
        await EnsureOkAsync(response, ct);
    }

    public async Task DeleteAsync(IReadOnlyCollection<string> paths, CancellationToken ct, string bucket = Bucket)
    {
        using var response = await SendAsync(HttpMethod.Delete, $"object/{bucket}", new { prefixes = paths }, ct);
        await EnsureOkAsync(response, ct);
    }

    private async Task<HttpResponseMessage> SendAsync(HttpMethod method, string path, object? body, CancellationToken ct)
    {
        if (!IsConfigured) throw new StorageException("Storage is not set up on the server yet: Supabase:SecretKey is missing.");

        using var request = new HttpRequestMessage(method, $"{_baseUrl}/{path}");
        request.Headers.Add("apikey", _secretKey);
        // Older service_role keys are JWTs and must also be sent as a bearer token. New sb_secret_ keys must not.
        if (_secretKey!.StartsWith("eyJ", StringComparison.Ordinal))
            request.Headers.Add("Authorization", $"Bearer {_secretKey}");
        if (body is not null) request.Content = body as HttpContent ?? JsonContent.Create(body);
        return await http.SendAsync(request, ct);
    }

    private static async Task EnsureOkAsync(HttpResponseMessage response, CancellationToken ct)
    {
        if (response.IsSuccessStatusCode) return;
        var details = await response.Content.ReadAsStringAsync(ct);
        throw new StorageException($"Storage answered {(int)response.StatusCode}: {details}");
    }

    private sealed record UploadLink([property: JsonPropertyName("url")] string? Url);

    private sealed record SignedLink(
        [property: JsonPropertyName("path")] string? Path,
        [property: JsonPropertyName("signedURL")] string? SignedUrl);
}

public class StorageException(string message) : Exception(message);
