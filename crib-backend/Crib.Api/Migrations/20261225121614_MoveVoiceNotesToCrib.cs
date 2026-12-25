using Crib.Api.Data;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace Crib.Api.Migrations;

// Moves voice notes out of "public" to sit with our other tables. Rows, access rules and grants move too.
// Written by hand, like AddVoiceNotes, because it does not change the EF model.
//
// The browser access granted here is taken away again by SendVoiceNotesThroughApi.
// "crib" does not need to be, and should not be, under Exposed schemas in Supabase.
[DbContext(typeof(CribDbContext))]
[Migration("20261225121614_MoveVoiceNotesToCrib")]
public class MoveVoiceNotesToCrib : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql(
            """
            alter table public.voice_notes set schema crib;
            alter function public.is_room_member(text) set schema crib;
            grant usage on schema crib to authenticated;
            """);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql(
            """
            revoke usage on schema crib from authenticated;
            alter table crib.voice_notes set schema public;
            """);
    }
}
