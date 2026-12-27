using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Crib.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddVoiceNoteReadsAndWords : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "words",
                schema: "crib",
                table: "voice_notes",
                type: "jsonb",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "VoiceNoteReads",
                schema: "crib",
                columns: table => new
                {
                    NoteId = table.Column<Guid>(type: "uuid", nullable: false),
                    UserId = table.Column<Guid>(type: "uuid", nullable: false),
                    HeardAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_VoiceNoteReads", x => new { x.NoteId, x.UserId });
                    table.ForeignKey(
                        name: "FK_VoiceNoteReads_Profiles_UserId",
                        column: x => x.UserId,
                        principalSchema: "crib",
                        principalTable: "Profiles",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_VoiceNoteReads_voice_notes_NoteId",
                        column: x => x.NoteId,
                        principalSchema: "crib",
                        principalTable: "voice_notes",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_VoiceNoteReads_UserId",
                schema: "crib",
                table: "VoiceNoteReads",
                column: "UserId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "VoiceNoteReads",
                schema: "crib");

            migrationBuilder.DropColumn(
                name: "words",
                schema: "crib",
                table: "voice_notes");
        }
    }
}
