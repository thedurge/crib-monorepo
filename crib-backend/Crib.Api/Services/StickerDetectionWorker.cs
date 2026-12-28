using Crib.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace Crib.Api.Services;

public class StickerDetectionWorker(
    IServiceScopeFactory scopes,
    IConfiguration config,
    ILogger<StickerDetectionWorker> logger) : BackgroundService
{
    private const int DefaultIntervalMinutes = 360; // 6 hours

    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        var intervalMinutes = config.GetValue<int?>("Stickers:DetectionIntervalMinutes") ?? DefaultIntervalMinutes;
        if (intervalMinutes < 1) intervalMinutes = DefaultIntervalMinutes;
        var interval = TimeSpan.FromMinutes(intervalMinutes);

        // Brief startup delay so the API boots cleanly before scanning rooms.
        try
        {
            await Task.Delay(TimeSpan.FromSeconds(60), ct);
        }
        catch (OperationCanceledException)
        {
            return;
        }

        using var timer = new PeriodicTimer(interval);
        do
        {
            try
            {
                await RunCycleAsync(ct);
            }
            catch (OperationCanceledException) when (ct.IsCancellationRequested)
            {
                return;
            }
            catch (Exception ex)
            {
                logger.LogError(ex, "StickerDetectionWorker cycle failed; will retry on next interval.");
            }
        }
        while (await timer.WaitForNextTickAsync(ct));
    }

    private async Task RunCycleAsync(CancellationToken ct)
    {
        List<Guid> roomIds;
        await using (var scope = scopes.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<CribDbContext>();
            roomIds = await db.Rooms.Select(r => r.Id).ToListAsync(ct);
        }

        foreach (var roomId in roomIds)
        {
            ct.ThrowIfCancellationRequested();
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                var detector = scope.ServiceProvider.GetRequiredService<IStickerDetectionService>();
                var created = await detector.DetectForRoomAsync(roomId, ct);
                if (created.Count > 0)
                {
                    logger.LogInformation("Detected {Count} new voice sticker(s) for room {RoomId}.", created.Count, roomId);
                }
            }
            catch (OperationCanceledException) when (ct.IsCancellationRequested)
            {
                throw;
            }
            catch (Exception ex)
            {
                logger.LogWarning(ex, "Sticker detection failed for room {RoomId}; continuing to next room.", roomId);
            }
        }
    }
}
