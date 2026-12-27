using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Crib.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddRoomSavedClips : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "RoomSavedClips",
                schema: "crib",
                columns: table => new
                {
                    RoomId = table.Column<Guid>(type: "uuid", nullable: false),
                    ClipId = table.Column<Guid>(type: "uuid", nullable: false),
                    SavedByUserId = table.Column<Guid>(type: "uuid", nullable: false),
                    SavedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_RoomSavedClips", x => new { x.RoomId, x.ClipId });
                    table.ForeignKey(
                        name: "FK_RoomSavedClips_CallClips_ClipId",
                        column: x => x.ClipId,
                        principalSchema: "crib",
                        principalTable: "CallClips",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_RoomSavedClips_Profiles_SavedByUserId",
                        column: x => x.SavedByUserId,
                        principalSchema: "crib",
                        principalTable: "Profiles",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_RoomSavedClips_Rooms_RoomId",
                        column: x => x.RoomId,
                        principalSchema: "crib",
                        principalTable: "Rooms",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_RoomSavedClips_ClipId",
                schema: "crib",
                table: "RoomSavedClips",
                column: "ClipId");

            migrationBuilder.CreateIndex(
                name: "IX_RoomSavedClips_SavedByUserId",
                schema: "crib",
                table: "RoomSavedClips",
                column: "SavedByUserId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "RoomSavedClips",
                schema: "crib");
        }
    }
}
