using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Crib.Api.Migrations;

// Voice notes now go through our API, so browsers lose their direct access and "crib" stays private.
// Up and Down are written by hand because the table already exists, from AddVoiceNotes. The designer
// file and snapshot are generated as usual, so later migrations can treat this table like any other.
public partial class SendVoiceNotesThroughApi : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql(
            """
            -- Row level security stays on with no rules left, which means browsers get nothing.
            drop policy if exists "Members read their rooms' notes" on crib.voice_notes;
            drop policy if exists "Members add notes as themselves" on crib.voice_notes;
            drop policy if exists "Members hear their rooms' audio" on storage.objects;
            drop policy if exists "Members upload audio to their rooms" on storage.objects;
            drop policy if exists "People delete their own audio" on storage.objects;
            drop function if exists crib.is_room_member(text);
            revoke all on crib.voice_notes from anon, authenticated;
            revoke usage on schema crib from anon, authenticated;

            alter table crib.voice_notes
                alter column sender_id drop default,
                alter column created_at drop default,
                add column status text not null default 'pending',
                add column attempts integer not null default 0,
                add column transcript text;
            update crib.voice_notes set translations = '{}' where translations is null;
            alter table crib.voice_notes
                alter column status drop default,
                alter column attempts drop default,
                alter column translations set not null,
                add constraint voice_notes_room_id_fkey
                    foreign key (room_id) references crib."Rooms" ("Id") on delete cascade,
                add constraint voice_notes_sender_id_fkey
                    foreign key (sender_id) references crib."Profiles" ("Id") on delete cascade;

            create index voice_notes_sender on crib.voice_notes (sender_id);
            create index voice_notes_reply_to on crib.voice_notes (reply_to_id);
            """);
    }

    // Puts the table back as it was. Browsers stay locked out: run the two earlier migrations'
    // rules again by hand if you really want direct access back.
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql(
            """
            drop index crib.voice_notes_reply_to;
            drop index crib.voice_notes_sender;
            alter table crib.voice_notes
                drop constraint voice_notes_sender_id_fkey,
                drop constraint voice_notes_room_id_fkey,
                alter column translations drop not null,
                alter column created_at set default now(),
                alter column sender_id set default auth.uid(),
                drop column transcript,
                drop column attempts,
                drop column status;
            """);
    }
}
