using Crib.Api.Data;
using Crib.Api.Models;
using Crib.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Crib.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/invites")]
public class InvitesController(CribDbContext db, ProfileService profiles) : ControllerBase
{
    // POST /api/invites/{code}/accept: join the room this code belongs to.
    [HttpPost("{code}/accept")]
    public async Task<ActionResult<RoomSummaryDto>> Accept(string code)
    {
        var cleanCode = code.Trim().ToUpperInvariant();

        var invite = await db.Invites
            .Include(i => i.Room)
            .SingleOrDefaultAsync(i => i.Code == cleanCode);
        if (invite is null || invite.ExpiresAt < DateTimeOffset.UtcNow)
        {
            return NotFound(new { message = "That code is not valid or has expired." });
        }

        var me = await profiles.GetOrCreateAsync(User);

        var alreadyMember = await db.RoomMembers
            .AnyAsync(m => m.RoomId == invite.RoomId && m.UserId == me.Id);
        if (!alreadyMember)
        {
            db.RoomMembers.Add(new RoomMember { RoomId = invite.RoomId, UserId = me.Id });
            await db.SaveChangesAsync();
        }

        var memberCount = await db.RoomMembers.CountAsync(m => m.RoomId == invite.RoomId);
        return new RoomSummaryDto(invite.Room.Id, invite.Room.Name, memberCount, invite.Room.CreatedAt);
    }
}
