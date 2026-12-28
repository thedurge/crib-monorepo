using Crib.Api.Data;

namespace Crib.Api.Services;

public interface IStickerDetectionService
{
    Task<List<Sticker>> DetectForRoomAsync(Guid roomId, CancellationToken ct = default);
}
