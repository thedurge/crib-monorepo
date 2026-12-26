using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Crib.Api.Migrations
{
    /// <inheritdoc />
    public partial class ShareProfileStyle : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "PhotoPath",
                schema: "crib",
                table: "Rooms",
                type: "character varying(120)",
                maxLength: 120,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Bubble",
                schema: "crib",
                table: "Profiles",
                type: "jsonb",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "PhotoPath",
                schema: "crib",
                table: "Profiles",
                type: "character varying(120)",
                maxLength: 120,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "TranscriptLang",
                schema: "crib",
                table: "Profiles",
                type: "character varying(10)",
                maxLength: 10,
                nullable: true);

            // Private bucket, with no rules for browsers: only our API can reach it.
            migrationBuilder.Sql(
                """
                insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
                values ('pictures', 'pictures', false, 300000, array['image/jpeg'])
                on conflict (id) do update
                    set public = excluded.public,
                        file_size_limit = excluded.file_size_limit,
                        allowed_mime_types = excluded.allowed_mime_types;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // The bucket stays, so undoing this never deletes anyone's pictures.
            migrationBuilder.DropColumn(
                name: "PhotoPath",
                schema: "crib",
                table: "Rooms");

            migrationBuilder.DropColumn(
                name: "Bubble",
                schema: "crib",
                table: "Profiles");

            migrationBuilder.DropColumn(
                name: "PhotoPath",
                schema: "crib",
                table: "Profiles");

            migrationBuilder.DropColumn(
                name: "TranscriptLang",
                schema: "crib",
                table: "Profiles");
        }
    }
}
