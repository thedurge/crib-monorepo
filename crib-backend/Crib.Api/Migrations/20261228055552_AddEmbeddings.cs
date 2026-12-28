using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Crib.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddEmbeddings : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<float[]>(
                name: "embedding",
                schema: "crib",
                table: "voice_notes",
                type: "real[]",
                nullable: true);

            migrationBuilder.AddColumn<float[]>(
                name: "Embedding",
                schema: "crib",
                table: "CallClips",
                type: "real[]",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "embedding",
                schema: "crib",
                table: "voice_notes");

            migrationBuilder.DropColumn(
                name: "Embedding",
                schema: "crib",
                table: "CallClips");
        }
    }
}
