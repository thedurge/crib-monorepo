using Microsoft.EntityFrameworkCore;

namespace Crib.Api.Data;

public class CribDbContext(DbContextOptions<CribDbContext> options) : DbContext(options)
{
    // Our tables live in their own schema, not in "public". See the guide for why.
    public const string Schema = "crib";

    public DbSet<Profile> Profiles => Set<Profile>();
    public DbSet<Room> Rooms => Set<Room>();
    public DbSet<RoomMember> RoomMembers => Set<RoomMember>();
    public DbSet<Invite> Invites => Set<Invite>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.HasDefaultSchema(Schema);

        modelBuilder.Entity<Profile>(entity =>
        {
            entity.Property(p => p.DisplayName).HasMaxLength(80);
            entity.Property(p => p.PreferredLang).HasMaxLength(10);
        });

        modelBuilder.Entity<Room>(entity =>
        {
            entity.Property(r => r.Name).HasMaxLength(80);
        });

        modelBuilder.Entity<RoomMember>(entity =>
        {
            // A person can be in a room only once.
            entity.HasKey(m => new { m.RoomId, m.UserId });
            entity.HasOne(m => m.Room).WithMany(r => r.Members).HasForeignKey(m => m.RoomId);
            entity.HasOne(m => m.User).WithMany().HasForeignKey(m => m.UserId);
        });

        modelBuilder.Entity<Invite>(entity =>
        {
            entity.HasKey(i => i.Code);
            entity.Property(i => i.Code).HasMaxLength(12);
            entity.HasOne(i => i.Room).WithMany().HasForeignKey(i => i.RoomId);
        });
    }
}
