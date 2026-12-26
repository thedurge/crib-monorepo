using Crib.Api.Data;
using Crib.Api.Models;
using Crib.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Supabase.AspNetCore.Authentication;

namespace Crib.Api.Controllers;

// Audio calls. Each room has one call that its members can walk in and out of.
[ApiController]
[Authorize]
[Route("api/rooms/{roomId:guid}")]
public class CallsController(CribDbContext db, Calls calls) : ControllerBase
{
    // GET /api/rooms/{roomId}/call: who is on the call right now. Empty when there is no call.
    [HttpGet("call")]
    public async Task<ActionResult<CallDto>> GetCall(Guid roomId, CancellationToken ct)
    {
        if (await FindMeAsync(roomId, ct) is null) return NotFound(new { message = "Room not found." });

        return new CallDto(await calls.WhoIsInAsync(roomId));
    }

    // POST /api/rooms/{roomId}/call-token: what the browser needs to join the call. The first person in starts it.
    [HttpPost("call-token")]
    [EnableRateLimiting("notes")]
    public async Task<ActionResult<CallTokenDto>> CreateToken(Guid roomId, CancellationToken ct)
    {
        var me = await FindMeAsync(roomId, ct);
        if (me is null) return NotFound(new { message = "Room not found." });

        var (url, token) = calls.CreatePass(roomId, me.Id, me.DisplayName);
        return new CallTokenDto(url, token);
    }

    // My profile, if I am in this room.
    private Task<Profile?> FindMeAsync(Guid roomId, CancellationToken ct)
    {
        var userId = User.GetSupabaseUserId();
        return db.RoomMembers
            .Where(m => m.RoomId == roomId && m.UserId == userId)
            .Select(m => m.User)
            .SingleOrDefaultAsync(ct);
    }
}
