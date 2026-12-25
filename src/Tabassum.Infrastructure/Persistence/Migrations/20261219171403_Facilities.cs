using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Tabassum.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class Facilities : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "ChairId",
                table: "Appointments",
                type: "uuid",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "Rooms",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    OrganizationId = table.Column<Guid>(type: "uuid", nullable: false),
                    ClinicId = table.Column<Guid>(type: "uuid", nullable: false),
                    Name = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false),
                    IsActive = table.Column<bool>(type: "boolean", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Rooms", x => x.Id);
                    table.ForeignKey(
                        name: "FK_Rooms_Clinics_ClinicId",
                        column: x => x.ClinicId,
                        principalTable: "Clinics",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "Chairs",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    OrganizationId = table.Column<Guid>(type: "uuid", nullable: false),
                    RoomId = table.Column<Guid>(type: "uuid", nullable: false),
                    Name = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false),
                    IsActive = table.Column<bool>(type: "boolean", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Chairs", x => x.Id);
                    table.ForeignKey(
                        name: "FK_Chairs_Rooms_RoomId",
                        column: x => x.RoomId,
                        principalTable: "Rooms",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_Appointments_ChairId",
                table: "Appointments",
                column: "ChairId");

            migrationBuilder.CreateIndex(
                name: "IX_Chairs_OrganizationId_RoomId",
                table: "Chairs",
                columns: new[] { "OrganizationId", "RoomId" });

            migrationBuilder.CreateIndex(
                name: "IX_Chairs_RoomId",
                table: "Chairs",
                column: "RoomId");

            migrationBuilder.CreateIndex(
                name: "IX_Rooms_ClinicId",
                table: "Rooms",
                column: "ClinicId");

            migrationBuilder.CreateIndex(
                name: "IX_Rooms_OrganizationId_ClinicId",
                table: "Rooms",
                columns: new[] { "OrganizationId", "ClinicId" });

            migrationBuilder.AddForeignKey(
                name: "FK_Appointments_Chairs_ChairId",
                table: "Appointments",
                column: "ChairId",
                principalTable: "Chairs",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.Sql("""
                ALTER TABLE "Appointments" ADD CONSTRAINT ex_appointments_chair_overlap
                EXCLUDE USING gist ("ChairId" WITH =, tstzrange("StartsAt", "EndsAt", '[)') WITH &&)
                WHERE ("ChairId" IS NOT NULL AND "Status" NOT IN ('Cancelled', 'NoShow'));
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("ALTER TABLE \"Appointments\" DROP CONSTRAINT IF EXISTS ex_appointments_chair_overlap;");

            migrationBuilder.DropForeignKey(
                name: "FK_Appointments_Chairs_ChairId",
                table: "Appointments");

            migrationBuilder.DropTable(
                name: "Chairs");

            migrationBuilder.DropTable(
                name: "Rooms");

            migrationBuilder.DropIndex(
                name: "IX_Appointments_ChairId",
                table: "Appointments");

            migrationBuilder.DropColumn(
                name: "ChairId",
                table: "Appointments");
        }
    }
}
