using Livekit.Server.Sdk.Dotnet;
using Microsoft.Extensions.Caching.Memory;

namespace Crib.Api.Services;

// Thrown when calls are not set up, or LiveKit cannot be reached.
public class CallsException(string message, Exception? inner = null) : Exception(message, inner);

// Audio calls. The sound goes between browsers and LiveKit; this API only decides who may join.
// Callers must check that the person belongs to the room first.
public class Calls(HttpClient http, IConfiguration config, IMemoryCache cache)
{
    // Only needed to get in. LiveKit keeps people connected after this runs out.
    private static readonly TimeSpan PassLifetime = TimeSpan.FromMinutes(10);
    // Everyone with a room open keeps asking who is in its call, so LiveKit is asked at most this often per room.
    private static readonly TimeSpan CacheFor = TimeSpan.FromSeconds(3);

    private string Url => Setting("LIVEKIT_URL");

    // A pass for one person to join one room's call, with their microphone and nothing else.
    public (string Url, string Token) CreatePass(Guid roomId, Guid userId, string name)
    {
        var token = new AccessToken(Setting("LIVEKIT_API_KEY"), Setting("LIVEKIT_API_SECRET"))
            .WithIdentity(userId.ToString())
            .WithName(name)
            .WithTtl(PassLifetime)
            .WithGrants(new VideoGrants
            {
                RoomJoin = true,
                Room = CallName(roomId),
                CanSubscribe = true,
                CanPublish = true,
                CanPublishSources = ["microphone"],
                CanPublishData = false,
            });
        return (Url, token.ToJwt());
    }

    // The people in this room's call right now.
    public async Task<List<Guid>> WhoIsInAsync(Guid roomId)
    {
        var key = $"call:{roomId}";
        if (cache.TryGetValue(key, out List<Guid>? known)) return known!;

        var people = await AskLiveKitAsync(roomId);
        cache.Set(key, people, CacheFor);
        return people;
    }

    private async Task<List<Guid>> AskLiveKitAsync(Guid roomId)
    {
        var client = new RoomServiceClient(Url, Setting("LIVEKIT_API_KEY"), Setting("LIVEKIT_API_SECRET"), http);
        try
        {
            var answer = await client.ListParticipants(new ListParticipantsRequest { Room = CallName(roomId) });
            return answer.Participants
                .Where(p => p.State != ParticipantInfo.Types.State.Disconnected)
                .Select(p => Guid.TryParse(p.Identity, out var id) ? id : (Guid?)null)
                .OfType<Guid>()
                .ToList();
        }
        catch (TwirpException ex) when ((int)ex.Status == StatusCodes.Status404NotFound)
        {
            // LiveKit only knows about a call while it is going on.
            return [];
        }
        catch (Exception ex) when (ex is TwirpException or HttpRequestException or OperationCanceledException)
        {
            throw new CallsException("Could not ask LiveKit who is in the call.", ex);
        }
    }

    private static string CallName(Guid roomId) => $"room-{roomId}";

    private string Setting(string name) =>
        config[name] is { Length: > 0 } value ? value : throw new CallsException($"{name} is not set.");
}
