using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Crib.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddVoiceStickers : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "audio_events",
                schema: "crib",
                table: "voice_notes",
                type: "jsonb",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "stickers",
                schema: "crib",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    SourceRoomId = table.Column<Guid>(type: "uuid", nullable: false),
                    PhraseKey = table.Column<string>(type: "character varying(160)", maxLength: 160, nullable: false),
                    DisplayText = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: false),
                    Type = table.Column<string>(type: "character varying(24)", maxLength: 24, nullable: false),
                    Status = table.Column<string>(type: "character varying(24)", maxLength: 24, nullable: false),
                    AudioPath = table.Column<string>(type: "text", nullable: false),
                    StartSec = table.Column<double>(type: "double precision", nullable: false),
                    EndSec = table.Column<double>(type: "double precision", nullable: false),
                    DurationSec = table.Column<float>(type: "real", nullable: false),
                    SourceNoteId = table.Column<Guid>(type: "uuid", nullable: true),
                    SourceClipId = table.Column<Guid>(type: "uuid", nullable: true),
                    AccentColor = table.Column<string>(type: "character varying(24)", maxLength: 24, nullable: true),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    ApprovedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    RejectedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_stickers", x => x.Id);
                    table.ForeignKey(
                        name: "FK_stickers_CallClips_SourceClipId",
                        column: x => x.SourceClipId,
                        principalSchema: "crib",
                        principalTable: "CallClips",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                    table.ForeignKey(
                        name: "FK_stickers_Rooms_SourceRoomId",
                        column: x => x.SourceRoomId,
                        principalSchema: "crib",
                        principalTable: "Rooms",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_stickers_voice_notes_SourceNoteId",
                        column: x => x.SourceNoteId,
                        principalSchema: "crib",
                        principalTable: "voice_notes",
                        principalColumn: "id",
                        onDelete: ReferentialAction.SetNull);
                });

            migrationBuilder.CreateTable(
                name: "memory_reactions",
                schema: "crib",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    ClipId = table.Column<Guid>(type: "uuid", nullable: false),
                    StickerId = table.Column<Guid>(type: "uuid", nullable: false),
                    UserId = table.Column<Guid>(type: "uuid", nullable: false),
                    RoomId = table.Column<Guid>(type: "uuid", nullable: false),
                    SlotIndex = table.Column<int>(type: "integer", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_memory_reactions", x => x.Id);
                    table.ForeignKey(
                        name: "FK_memory_reactions_CallClips_ClipId",
                        column: x => x.ClipId,
                        principalSchema: "crib",
                        principalTable: "CallClips",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_memory_reactions_Profiles_UserId",
                        column: x => x.UserId,
                        principalSchema: "crib",
                        principalTable: "Profiles",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_memory_reactions_Rooms_RoomId",
                        column: x => x.RoomId,
                        principalSchema: "crib",
                        principalTable: "Rooms",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_memory_reactions_stickers_StickerId",
                        column: x => x.StickerId,
                        principalSchema: "crib",
                        principalTable: "stickers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "note_reactions",
                schema: "crib",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    NoteId = table.Column<Guid>(type: "uuid", nullable: false),
                    StickerId = table.Column<Guid>(type: "uuid", nullable: false),
                    UserId = table.Column<Guid>(type: "uuid", nullable: false),
                    RoomId = table.Column<Guid>(type: "uuid", nullable: false),
                    SlotIndex = table.Column<int>(type: "integer", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_note_reactions", x => x.Id);
                    table.ForeignKey(
                        name: "FK_note_reactions_Profiles_UserId",
                        column: x => x.UserId,
                        principalSchema: "crib",
                        principalTable: "Profiles",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_note_reactions_Rooms_RoomId",
                        column: x => x.RoomId,
                        principalSchema: "crib",
                        principalTable: "Rooms",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_note_reactions_stickers_StickerId",
                        column: x => x.StickerId,
                        principalSchema: "crib",
                        principalTable: "stickers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_note_reactions_voice_notes_NoteId",
                        column: x => x.NoteId,
                        principalSchema: "crib",
                        principalTable: "voice_notes",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "room_saved_stickers",
                schema: "crib",
                columns: table => new
                {
                    RoomId = table.Column<Guid>(type: "uuid", nullable: false),
                    StickerId = table.Column<Guid>(type: "uuid", nullable: false),
                    SavedByUserId = table.Column<Guid>(type: "uuid", nullable: false),
                    SavedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_room_saved_stickers", x => new { x.RoomId, x.StickerId });
                    table.ForeignKey(
                        name: "FK_room_saved_stickers_Profiles_SavedByUserId",
                        column: x => x.SavedByUserId,
                        principalSchema: "crib",
                        principalTable: "Profiles",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_room_saved_stickers_Rooms_RoomId",
                        column: x => x.RoomId,
                        principalSchema: "crib",
                        principalTable: "Rooms",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_room_saved_stickers_stickers_StickerId",
                        column: x => x.StickerId,
                        principalSchema: "crib",
                        principalTable: "stickers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "sticker_speakers",
                schema: "crib",
                columns: table => new
                {
                    StickerId = table.Column<Guid>(type: "uuid", nullable: false),
                    UserId = table.Column<Guid>(type: "uuid", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_sticker_speakers", x => new { x.StickerId, x.UserId });
                    table.ForeignKey(
                        name: "FK_sticker_speakers_Profiles_UserId",
                        column: x => x.UserId,
                        principalSchema: "crib",
                        principalTable: "Profiles",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_sticker_speakers_stickers_StickerId",
                        column: x => x.StickerId,
                        principalSchema: "crib",
                        principalTable: "stickers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_memory_reactions_ClipId_UserId",
                schema: "crib",
                table: "memory_reactions",
                columns: new[] { "ClipId", "UserId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_memory_reactions_RoomId",
                schema: "crib",
                table: "memory_reactions",
                column: "RoomId");

            migrationBuilder.CreateIndex(
                name: "IX_memory_reactions_StickerId",
                schema: "crib",
                table: "memory_reactions",
                column: "StickerId");

            migrationBuilder.CreateIndex(
                name: "IX_memory_reactions_UserId",
                schema: "crib",
                table: "memory_reactions",
                column: "UserId");

            migrationBuilder.CreateIndex(
                name: "IX_note_reactions_NoteId_UserId",
                schema: "crib",
                table: "note_reactions",
                columns: new[] { "NoteId", "UserId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_note_reactions_RoomId",
                schema: "crib",
                table: "note_reactions",
                column: "RoomId");

            migrationBuilder.CreateIndex(
                name: "IX_note_reactions_StickerId",
                schema: "crib",
                table: "note_reactions",
                column: "StickerId");

            migrationBuilder.CreateIndex(
                name: "IX_note_reactions_UserId",
                schema: "crib",
                table: "note_reactions",
                column: "UserId");

            migrationBuilder.CreateIndex(
                name: "IX_room_saved_stickers_SavedByUserId",
                schema: "crib",
                table: "room_saved_stickers",
                column: "SavedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_room_saved_stickers_StickerId",
                schema: "crib",
                table: "room_saved_stickers",
                column: "StickerId");

            migrationBuilder.CreateIndex(
                name: "IX_sticker_speakers_UserId",
                schema: "crib",
                table: "sticker_speakers",
                column: "UserId");

            migrationBuilder.CreateIndex(
                name: "IX_stickers_SourceClipId",
                schema: "crib",
                table: "stickers",
                column: "SourceClipId");

            migrationBuilder.CreateIndex(
                name: "IX_stickers_SourceNoteId",
                schema: "crib",
                table: "stickers",
                column: "SourceNoteId");

            migrationBuilder.CreateIndex(
                name: "IX_stickers_SourceRoomId_PhraseKey",
                schema: "crib",
                table: "stickers",
                columns: new[] { "SourceRoomId", "PhraseKey" });

            migrationBuilder.CreateIndex(
                name: "IX_stickers_SourceRoomId_Status",
                schema: "crib",
                table: "stickers",
                columns: new[] { "SourceRoomId", "Status" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "memory_reactions",
                schema: "crib");

            migrationBuilder.DropTable(
                name: "note_reactions",
                schema: "crib");

            migrationBuilder.DropTable(
                name: "room_saved_stickers",
                schema: "crib");

            migrationBuilder.DropTable(
                name: "sticker_speakers",
                schema: "crib");

            migrationBuilder.DropTable(
                name: "stickers",
                schema: "crib");

            migrationBuilder.DropColumn(
                name: "audio_events",
                schema: "crib",
                table: "voice_notes");
        }
    }
}
