using Crib.Api.Data;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace Crib.Api.Migrations;

// Storage for voice notes, which browsers send straight to Supabase.
// Written by hand: it is all Supabase access rules, which EF cannot generate, and it does not
// change the EF model. That is why it has no designer file and leaves the model snapshot alone.
[DbContext(typeof(CribDbContext))]
[Migration("20261225115417_AddVoiceNotes")]
public class AddVoiceNotes : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql(
            """
            -- Is the signed-in person in this room? Runs with the owner's rights because
            -- browsers cannot read the crib schema. It only ever answers about the caller.
            create or replace function public.is_room_member(room text)
            returns boolean
            language sql
            stable
            security definer
            set search_path = ''
            as $$
                select exists (
                    select 1
                    from crib."RoomMembers" m
                    where m."RoomId"::text = lower(room)
                      and m."UserId" = (select auth.uid())
                );
            $$;

            revoke execute on function public.is_room_member(text) from public, anon;
            grant execute on function public.is_room_member(text) to authenticated;

            -- One row per voice note. The audio itself is in the bucket below.
            create table if not exists public.voice_notes (
                id           uuid primary key,
                room_id      uuid not null,
                sender_id    uuid not null default auth.uid(),
                audio_path   text not null unique,
                duration_sec real not null check (duration_sec > 0 and duration_sec <= 610),
                peaks        real[] not null check (cardinality(peaks) <= 100),
                reply_to_id  uuid references public.voice_notes (id) on delete set null,
                created_at   timestamptz not null default now(),

                -- For the backend to fill in after transcribing. Browsers cannot write these.
                language_code text,
                as_spoken     text,
                translations  jsonb,

                -- A note can only point at audio in its own room's folder.
                check (audio_path like room_id::text || '/%')
            );

            create index if not exists voice_notes_room_created on public.voice_notes (room_id, created_at);

            alter table public.voice_notes enable row level security;

            revoke all on public.voice_notes from anon, authenticated;
            grant select on public.voice_notes to authenticated;
            -- sender_id and created_at are left out on purpose: the database sets them, so they can't be faked.
            grant insert (id, room_id, audio_path, duration_sec, peaks, reply_to_id) on public.voice_notes to authenticated;

            drop policy if exists "Members read their rooms' notes" on public.voice_notes;
            create policy "Members read their rooms' notes" on public.voice_notes
                for select to authenticated
                using (public.is_room_member(room_id::text));

            drop policy if exists "Members add notes as themselves" on public.voice_notes;
            create policy "Members add notes as themselves" on public.voice_notes
                for insert to authenticated
                with check (sender_id = (select auth.uid()) and public.is_room_member(room_id::text));

            -- Private bucket. Files are stored as <room id>/<note id>.<extension>
            insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
            values ('voice-notes', 'voice-notes', false, 20971520, array['audio/webm', 'audio/mp4', 'audio/ogg'])
            on conflict (id) do update
                set public = excluded.public,
                    file_size_limit = excluded.file_size_limit,
                    allowed_mime_types = excluded.allowed_mime_types;

            drop policy if exists "Members hear their rooms' audio" on storage.objects;
            create policy "Members hear their rooms' audio" on storage.objects
                for select to authenticated
                using (bucket_id = 'voice-notes' and public.is_room_member(split_part(name, '/', 1)));

            drop policy if exists "Members upload audio to their rooms" on storage.objects;
            create policy "Members upload audio to their rooms" on storage.objects
                for insert to authenticated
                with check (bucket_id = 'voice-notes' and public.is_room_member(split_part(name, '/', 1)));

            drop policy if exists "People delete their own audio" on storage.objects;
            create policy "People delete their own audio" on storage.objects
                for delete to authenticated
                using (bucket_id = 'voice-notes' and owner_id = (select auth.uid())::text);
            """);
    }

    // Leaves the bucket and its audio in place, so undoing this never deletes recordings.
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql(
            """
            drop policy if exists "Members hear their rooms' audio" on storage.objects;
            drop policy if exists "Members upload audio to their rooms" on storage.objects;
            drop policy if exists "People delete their own audio" on storage.objects;
            drop table if exists public.voice_notes;
            drop function if exists public.is_room_member(text);
            """);
    }
}
