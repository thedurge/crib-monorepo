namespace Crib.Api.Services;

// Profile and room pictures. They are small, so they pass through this API, which can check them first.
// The bucket is private: people get links only through the endpoints that check who shares a room.
public class Pictures(SupabaseStorage storage, ILogger<Pictures> logger)
{
    private const string Bucket = "pictures";
    public const int MaxBytes = 300_000;
    // The React app keeps using a link for up to 12 hours, so links must outlive that.
    private static readonly TimeSpan LinkLifetime = TimeSpan.FromHours(24);

    // Saves the picture in the request and returns its path, or null if it is not a JPEG.
    public async Task<string?> SaveAsync(string folder, HttpRequest request, CancellationToken ct)
    {
        using var body = new MemoryStream();
        await request.Body.CopyToAsync(body, ct);
        var bytes = body.ToArray();
        // Every JPEG starts with these three bytes.
        if (!bytes.AsSpan().StartsWith((ReadOnlySpan<byte>)[0xFF, 0xD8, 0xFF])) return null;

        // A new name every time, so nobody keeps seeing the old picture from their browser's cache.
        var path = $"{folder}/{Guid.NewGuid()}.jpg";
        await storage.UploadAsync(Bucket, path, bytes, "image/jpeg", ct);
        return path;
    }

    // Links for the pictures we can reach. Rooms still open, with initials, when storage is having a bad day.
    public async Task<Dictionary<string, string>> LinksAsync(IEnumerable<string?> paths, CancellationToken ct)
    {
        var wanted = paths.OfType<string>().Distinct().ToList();
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(TimeSpan.FromSeconds(8));
        try
        {
            return await storage.CreateLinksAsync(wanted, LinkLifetime, timeout.Token, Bucket);
        }
        catch (Exception ex) when (ex is StorageException or HttpRequestException or OperationCanceledException
                                   && !ct.IsCancellationRequested)
        {
            logger.LogWarning(ex, "Could not get links for pictures.");
            return [];
        }
    }

    public async Task<string?> LinkAsync(string? path, CancellationToken ct) =>
        path is null ? null : (await LinksAsync([path], ct)).GetValueOrDefault(path);

    // Tidying up after a change. The change itself is already saved, so a failure here only leaves a stray file.
    public async Task DeleteAsync(string? path)
    {
        if (path is null) return;
        try
        {
            await storage.DeleteAsync([path], CancellationToken.None, Bucket);
        }
        catch (Exception ex) when (ex is StorageException or HttpRequestException or OperationCanceledException)
        {
            logger.LogWarning(ex, "Could not delete the old picture {Path}.", path);
        }
    }
}
