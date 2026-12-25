using System.Security.Claims;
using Crib.Api.Data;
using Microsoft.EntityFrameworkCore;
using Supabase.AspNetCore.Authentication;

namespace Crib.Api.Services;

public class ProfileService(CribDbContext db)
{
    // Returns the caller's profile, creating it the first time we see them.
    public async Task<Profile> GetOrCreateAsync(ClaimsPrincipal user)
    {
        var userId = user.GetSupabaseUserId();

        var profile = await db.Profiles.FindAsync(userId);
        if (profile is not null)
        {
            return profile;
        }

        // Start with the part of the email before the @ as the name.
        var email = user.FindFirst("email")?.Value ?? user.FindFirst(ClaimTypes.Email)?.Value;
        profile = new Profile
        {
            Id = userId,
            DisplayName = email?.Split('@')[0] ?? "Friend",
        };
        db.Profiles.Add(profile);

        try
        {
            await db.SaveChangesAsync();
        }
        catch (DbUpdateException)
        {
            // Two requests arrived at the same moment and the other one created the profile first.
            db.Entry(profile).State = EntityState.Detached;
            profile = await db.Profiles.SingleAsync(p => p.Id == userId);
        }

        return profile;
    }
}
