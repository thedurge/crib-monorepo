using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Crib.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddCallSessionsAndClips : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "CallSessions",
                schema: "crib",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    RoomId = table.Column<Guid>(type: "uuid", nullable: false),
                    StartedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    EndedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    Status = table.Column<string>(type: "character varying(24)", maxLength: 24, nullable: false),
                    Attempts = table.Column<int>(type: "integer", nullable: false),
                    Error = table.Column<string>(type: "text", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CallSessions", x => x.Id);
                    table.ForeignKey(
                        name: "FK_CallSessions_Rooms_RoomId",
                        column: x => x.RoomId,
                        principalSchema: "crib",
                        principalTable: "Rooms",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "CallClips",
                schema: "crib",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    SessionId = table.Column<Guid>(type: "uuid", nullable: false),
                    RoomId = table.Column<Guid>(type: "uuid", nullable: false),
                    Title = table.Column<string>(type: "character varying(160)", maxLength: 160, nullable: false),
                    Reason = table.Column<string>(type: "text", nullable: false),
                    Vibe = table.Column<string>(type: "character varying(40)", maxLength: 40, nullable: false),
                    HighlightType = table.Column<string>(type: "character varying(40)", maxLength: 40, nullable: false),
                    Score = table.Column<double>(type: "double precision", nullable: false),
                    StartSec = table.Column<double>(type: "double precision", nullable: false),
                    EndSec = table.Column<double>(type: "double precision", nullable: false),
                    SpeakerIds = table.Column<Guid[]>(type: "uuid[]", nullable: false),
                    Segments = table.Column<string>(type: "jsonb", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CallClips", x => x.Id);
                    table.ForeignKey(
                        name: "FK_CallClips_CallSessions_SessionId",
                        column: x => x.SessionId,
                        principalSchema: "crib",
                        principalTable: "CallSessions",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_CallClips_Rooms_RoomId",
                        column: x => x.RoomId,
                        principalSchema: "crib",
                        principalTable: "Rooms",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "CallMarkers",
                schema: "crib",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    SessionId = table.Column<Guid>(type: "uuid", nullable: false),
                    UserId = table.Column<Guid>(type: "uuid", nullable: false),
                    Kind = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                    OffsetSec = table.Column<double>(type: "double precision", nullable: false),
                    Intensity = table.Column<double>(type: "double precision", nullable: true),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CallMarkers", x => x.Id);
                    table.ForeignKey(
                        name: "FK_CallMarkers_CallSessions_SessionId",
                        column: x => x.SessionId,
                        principalSchema: "crib",
                        principalTable: "CallSessions",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_CallMarkers_Profiles_UserId",
                        column: x => x.UserId,
                        principalSchema: "crib",
                        principalTable: "Profiles",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "CallTracks",
                schema: "crib",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    SessionId = table.Column<Guid>(type: "uuid", nullable: false),
                    UserId = table.Column<Guid>(type: "uuid", nullable: false),
                    AudioPath = table.Column<string>(type: "text", nullable: false),
                    StartedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    DurationSec = table.Column<float>(type: "real", nullable: false),
                    Peaks = table.Column<float[]>(type: "real[]", nullable: false),
                    Status = table.Column<string>(type: "character varying(24)", maxLength: 24, nullable: false),
                    LanguageCode = table.Column<string>(type: "text", nullable: true),
                    Transcript = table.Column<string>(type: "text", nullable: true),
                    AsSpoken = table.Column<string>(type: "text", nullable: true),
                    SegmentsJson = table.Column<string>(type: "text", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CallTracks", x => x.Id);
                    table.ForeignKey(
                        name: "FK_CallTracks_CallSessions_SessionId",
                        column: x => x.SessionId,
                        principalSchema: "crib",
                        principalTable: "CallSessions",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_CallTracks_Profiles_UserId",
                        column: x => x.UserId,
                        principalSchema: "crib",
                        principalTable: "Profiles",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_CallClips_RoomId_CreatedAt",
                schema: "crib",
                table: "CallClips",
                columns: new[] { "RoomId", "CreatedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_CallClips_SessionId",
                schema: "crib",
                table: "CallClips",
                column: "SessionId");

            migrationBuilder.CreateIndex(
                name: "IX_CallMarkers_SessionId",
                schema: "crib",
                table: "CallMarkers",
                column: "SessionId");

            migrationBuilder.CreateIndex(
                name: "IX_CallMarkers_UserId",
                schema: "crib",
                table: "CallMarkers",
                column: "UserId");

            migrationBuilder.CreateIndex(
                name: "IX_CallSessions_RoomId_Status",
                schema: "crib",
                table: "CallSessions",
                columns: new[] { "RoomId", "Status" });

            migrationBuilder.CreateIndex(
                name: "IX_CallTracks_AudioPath",
                schema: "crib",
                table: "CallTracks",
                column: "AudioPath",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_CallTracks_SessionId",
                schema: "crib",
                table: "CallTracks",
                column: "SessionId");

            migrationBuilder.CreateIndex(
                name: "IX_CallTracks_UserId",
                schema: "crib",
                table: "CallTracks",
                column: "UserId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "CallClips",
                schema: "crib");

            migrationBuilder.DropTable(
                name: "CallMarkers",
                schema: "crib");

            migrationBuilder.DropTable(
                name: "CallTracks",
                schema: "crib");

            migrationBuilder.DropTable(
                name: "CallSessions",
                schema: "crib");
        }
    }
}
