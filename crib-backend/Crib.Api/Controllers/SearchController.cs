using Crib.Api.Data;
using Crib.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Supabase.AspNetCore.Authentication;

namespace Crib.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/rooms/{roomId:guid}/search")]
public class SearchController(CribDbContext db, RoomSearchService searchService) : ControllerBase
{
    // GET /api/rooms/{roomId}/search?q=...&limit=15
    [HttpGet]
    public async Task<ActionResult<RoomSearchResponseDto>> SearchRoom(
        Guid roomId,
        [FromQuery] string? q,
        [FromQuery] int limit = 15,
        CancellationToken ct = default)
    {
        var userId = User.GetSupabaseUserId();
        var isMember = await db.RoomMembers.AnyAsync(m => m.RoomId == roomId && m.UserId == userId, ct);
        if (!isMember)
            return NotFound(new { message = "Room not found." });

        if (string.IsNullOrWhiteSpace(q) || q.Trim().Length < 2)
            return new RoomSearchResponseDto(q?.Trim() ?? string.Empty, []);

        return await searchService.SearchRoomAsync(roomId, q, limit, ct);
    }
}
