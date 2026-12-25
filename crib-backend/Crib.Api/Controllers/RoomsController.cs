using System.Security.Cryptography;
using Crib.Api.Data;
using Crib.Api.Models;
using Crib.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Supabase.AspNetCore.Authentication;

namespace Crib.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/rooms")]
public class RoomsController(CribDbContext db, ProfileService profiles) : ControllerBase
{
    // GET /api/rooms: the rooms I belong to, newest first.
    [HttpGet]
    public async Task<List<RoomSummaryDto>> GetMyRooms()
    {
        var userId = User.GetSupabaseUserId();

        return await db.Rooms
            .Where(r => r.Members.Any(m => m.UserId == userId))
            .OrderByDescending(r => r.CreatedAt)
            .Select(r => new RoomSummaryDto(r.Id, r.Name, r.Members.Count, r.CreatedAt))
            .ToListAsync();
    }

    // POST /api/rooms: create a room and add me as its first member.
    [HttpPost]
    public async Task<ActionResult<RoomSummaryDto>> Create(CreateRoomRequest request)
    {
        var name = request.Name.Trim();
        if (name.Length == 0 || name.Length > 80)
        {
            return BadRequest(new { message = "Give the room a name of up to 80 characters." });
        }

        var me = await profiles.GetOrCreateAsync(User);

        var room = new Room { Name = name, CreatedBy = me.Id };
        room.Members.Add(new RoomMember { UserId = me.Id });
        db.Rooms.Add(room);
        await db.SaveChangesAsync();

        return new RoomSummaryDto(room.Id, room.Name, 1, room.CreatedAt);
    }

    // GET /api/rooms/{id}: one room and its members. Only members can see it.
    [HttpGet("{id:guid}")]
    public async Task<ActionResult<RoomDetailDto>> GetRoom(Guid id)
    {
        var userId = User.GetSupabaseUserId();

        var room = await db.Rooms
            .Include(r => r.Members)
            .ThenInclude(m => m.User)
            .SingleOrDefaultAsync(r => r.Id == id && r.Members.Any(m => m.UserId == userId));
        if (room is null)
        {
            // Same answer whether the room does not exist or I am not in it.
            return NotFound(new { message = "Room not found." });
        }

        var members = room.Members
            .OrderBy(m => m.JoinedAt)
            .Select(m => new MemberDto(m.UserId, m.User.DisplayName, m.User.PreferredLang))
            .ToList();

        return new RoomDetailDto(room.Id, room.Name, room.CreatedAt, members);
    }

    // POST /api/rooms/{id}/invites: make a code that other people can join with.
    [HttpPost("{id:guid}/invites")]
    public async Task<ActionResult<InviteDto>> CreateInvite(Guid id)
    {
        var userId = User.GetSupabaseUserId();

        var isMember = await db.RoomMembers.AnyAsync(m => m.RoomId == id && m.UserId == userId);
        if (!isMember)
        {
            return NotFound(new { message = "Room not found." });
        }

        var invite = new Invite
        {
            // No 0, O, 1 or I, so the code is easy to read out loud.
            Code = RandomNumberGenerator.GetString("ABCDEFGHJKLMNPQRSTUVWXYZ23456789", 8),
            RoomId = id,
            ExpiresAt = DateTimeOffset.UtcNow.AddDays(7),
        };
        db.Invites.Add(invite);
        await db.SaveChangesAsync();

        return new InviteDto(invite.Code, invite.ExpiresAt);
    }
}
