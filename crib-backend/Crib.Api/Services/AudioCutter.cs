using System.Collections.Concurrent;
using System.Diagnostics;
using System.Globalization;

namespace Crib.Api.Services;

public sealed record AudioCutResult(
    string AudioPath,
    double StartSec,
    double EndSec,
    float DurationSec,
    bool WasCut);

public class AudioCutter(
    SupabaseStorage storage,
    IConfiguration config,
    ILogger<AudioCutter> logger)
{
    private static readonly ConcurrentDictionary<string, bool> FfmpegAvailabilityCache = new(StringComparer.Ordinal);

    public async Task<AudioCutResult> CutAndUploadAsync(
        Guid stickerId,
        string sourceAudioPath,
        double startSec,
        double endSec,
        CancellationToken ct = default)
    {
        var safeStart = Math.Max(0.0, startSec);
        var safeEnd = Math.Max(safeStart + 0.2, endSec);
        var fallbackDuration = (float)Math.Max(0.2, safeEnd - safeStart);

        if (!storage.IsConfigured || string.IsNullOrWhiteSpace(sourceAudioPath))
        {
            return new AudioCutResult(sourceAudioPath, safeStart, safeEnd, fallbackDuration, WasCut: false);
        }

        var ffmpegPath = ResolveFfmpegPath();
        if (!IsFfmpegAvailable(ffmpegPath))
        {
            logger.LogWarning("ffmpeg ({FfmpegPath}) is not available; falling back to source audio span for sticker {StickerId}.", ffmpegPath, stickerId);
            return new AudioCutResult(sourceAudioPath, safeStart, safeEnd, fallbackDuration, WasCut: false);
        }

        var tempDir = Path.Combine(Path.GetTempPath(), $"crib-sticker-{stickerId:N}");
        var srcExt = Path.GetExtension(sourceAudioPath);
        if (string.IsNullOrWhiteSpace(srcExt)) srcExt = ".webm";
        var inputFile = Path.Combine(tempDir, $"source{srcExt}");
        var outputFile = Path.Combine(tempDir, $"{stickerId:N}.mp4");

        try
        {
            Directory.CreateDirectory(tempDir);

            await using (var downloaded = await storage.DownloadAsync(sourceAudioPath, ct))
            await using (var fs = File.Create(inputFile))
            {
                await downloaded.CopyToAsync(fs, ct);
            }

            var startArg = safeStart.ToString("0.###", CultureInfo.InvariantCulture);
            var endArg = safeEnd.ToString("0.###", CultureInfo.InvariantCulture);

            using var process = new Process
            {
                StartInfo = new ProcessStartInfo
                {
                    FileName = ffmpegPath,
                    RedirectStandardOutput = true,
                    RedirectStandardError = true,
                    UseShellExecute = false,
                    CreateNoWindow = true
                }
            };

            process.StartInfo.ArgumentList.Add("-y");
            process.StartInfo.ArgumentList.Add("-i");
            process.StartInfo.ArgumentList.Add(inputFile);
            process.StartInfo.ArgumentList.Add("-ss");
            process.StartInfo.ArgumentList.Add(startArg);
            process.StartInfo.ArgumentList.Add("-to");
            process.StartInfo.ArgumentList.Add(endArg);
            process.StartInfo.ArgumentList.Add("-vn");
            process.StartInfo.ArgumentList.Add("-c:a");
            process.StartInfo.ArgumentList.Add("aac");
            process.StartInfo.ArgumentList.Add("-b:a");
            process.StartInfo.ArgumentList.Add("96k");
            process.StartInfo.ArgumentList.Add("-movflags");
            process.StartInfo.ArgumentList.Add("+faststart");
            process.StartInfo.ArgumentList.Add(outputFile);

            if (!process.Start())
            {
                logger.LogWarning("Could not start ffmpeg for sticker {StickerId}; falling back to source audio span.", stickerId);
                return new AudioCutResult(sourceAudioPath, safeStart, safeEnd, fallbackDuration, WasCut: false);
            }

            using var timeoutCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timeoutCts.CancelAfter(TimeSpan.FromSeconds(30));

            var stderrTask = process.StandardError.ReadToEndAsync(timeoutCts.Token);
            await process.WaitForExitAsync(timeoutCts.Token);
            var stderr = await stderrTask;

            if (process.ExitCode != 0 || !File.Exists(outputFile))
            {
                logger.LogWarning(
                    "ffmpeg exited with {ExitCode} for sticker {StickerId}: {Stderr}. Falling back to source audio span.",
                    process.ExitCode, stickerId, stderr);
                return new AudioCutResult(sourceAudioPath, safeStart, safeEnd, fallbackDuration, WasCut: false);
            }

            var bytes = await File.ReadAllBytesAsync(outputFile, ct);
            if (bytes.Length == 0)
            {
                logger.LogWarning("ffmpeg produced empty output for sticker {StickerId}; falling back to source audio span.", stickerId);
                return new AudioCutResult(sourceAudioPath, safeStart, safeEnd, fallbackDuration, WasCut: false);
            }

            var targetPath = $"stickers/{stickerId:N}.mp4";
            await storage.UploadAsync(SupabaseStorage.Bucket, targetPath, bytes, "audio/mp4", ct);

            return new AudioCutResult(targetPath, 0.0, fallbackDuration, fallbackDuration, WasCut: true);
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested)
        {
            throw;
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "AudioCutter failed for sticker {StickerId}; falling back to source audio span.", stickerId);
            return new AudioCutResult(sourceAudioPath, safeStart, safeEnd, fallbackDuration, WasCut: false);
        }
        finally
        {
            try
            {
                if (Directory.Exists(tempDir)) Directory.Delete(tempDir, recursive: true);
            }
            catch
            {
                // Best-effort cleanup.
            }
        }
    }

    private string ResolveFfmpegPath()
    {
        var configured = config["Stickers:FfmpegPath"] ?? Environment.GetEnvironmentVariable("FFMPEG_PATH");
        return string.IsNullOrWhiteSpace(configured) ? "ffmpeg" : configured.Trim();
    }

    private static bool IsFfmpegAvailable(string ffmpegPath)
    {
        return FfmpegAvailabilityCache.GetOrAdd(ffmpegPath, static path =>
        {
            try
            {
                using var probe = new Process
                {
                    StartInfo = new ProcessStartInfo
                    {
                        FileName = path,
                        RedirectStandardOutput = true,
                        RedirectStandardError = true,
                        UseShellExecute = false,
                        CreateNoWindow = true
                    }
                };
                probe.StartInfo.ArgumentList.Add("-version");
                if (!probe.Start()) return false;
                if (!probe.WaitForExit(5000))
                {
                    try { probe.Kill(); } catch { }
                    return false;
                }
                return probe.ExitCode == 0;
            }
            catch
            {
                return false;
            }
        });
    }
}
