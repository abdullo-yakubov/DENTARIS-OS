using System;
using Tabassum.Infrastructure.Persistence.Sql;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Tabassum.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class ClinicModules : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_PayRules_OrganizationId_UserId_EffectiveFrom",
                table: "PayRules");

            migrationBuilder.AddColumn<string>(
                name: "Basis",
                table: "PayRules",
                type: "character varying(16)",
                maxLength: 16,
                nullable: false,
                defaultValue: "Work");

            migrationBuilder.AddColumn<string>(
                name: "Reason",
                table: "PayRules",
                type: "character varying(300)",
                maxLength: 300,
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "Version",
                table: "PayRules",
                type: "integer",
                nullable: false,
                defaultValue: 1);

            migrationBuilder.AddColumn<Guid>(
                name: "MergedIntoId",
                table: "Patients",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "AppointmentId",
                table: "PatientFiles",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "Category",
                table: "PatientFiles",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<string>(
                name: "Description",
                table: "PatientFiles",
                type: "character varying(500)",
                maxLength: 500,
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "ScanStatus",
                table: "PatientFiles",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<DateOnly>(
                name: "TakenOn",
                table: "PatientFiles",
                type: "date",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "ToothFdi",
                table: "PatientFiles",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "NeedsClinical",
                table: "PatientDocuments",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<Guid>(
                name: "ReplacesId",
                table: "PatientDocuments",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "HoldMinutes",
                table: "OnlineBookingSettings",
                type: "integer",
                nullable: false,
                defaultValue: 120);

            migrationBuilder.AddColumn<string>(
                name: "Reason",
                table: "AuditEntries",
                type: "character varying(500)",
                maxLength: 500,
                nullable: true);

            migrationBuilder.CreateTable(
                name: "CareTasks",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    OrganizationId = table.Column<Guid>(type: "uuid", nullable: false),
                    Kind = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                    DedupKey = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: true),
                    State = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    Priority = table.Column<int>(type: "integer", nullable: false),
                    DueOn = table.Column<DateOnly>(type: "date", nullable: false),
                    SnoozedUntil = table.Column<DateOnly>(type: "date", nullable: true),
                    PatientId = table.Column<Guid>(type: "uuid", nullable: true),
                    SubjectId = table.Column<Guid>(type: "uuid", nullable: true),
                    AssigneeId = table.Column<Guid>(type: "uuid", nullable: true),
                    AssigneeRole = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: true),
                    Title = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: true),
                    Note = table.Column<string>(type: "character varying(2000)", maxLength: 2000, nullable: true),
                    Clinical = table.Column<bool>(type: "boolean", nullable: false),
                    ParamsJson = table.Column<string>(type: "character varying(2000)", maxLength: 2000, nullable: false),
                    CreatedById = table.Column<Guid>(type: "uuid", nullable: true),
                    ClosedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    ClosedById = table.Column<Guid>(type: "uuid", nullable: true),
                    ResolvedBySystem = table.Column<bool>(type: "boolean", nullable: false),
                    Version = table.Column<int>(type: "integer", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CareTasks", x => x.Id);
                    table.ForeignKey(
                        name: "FK_CareTasks_Patients_PatientId",
                        column: x => x.PatientId,
                        principalTable: "Patients",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "ConsentRecords",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    OrganizationId = table.Column<Guid>(type: "uuid", nullable: false),
                    PatientId = table.Column<Guid>(type: "uuid", nullable: false),
                    Channel = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    Granted = table.Column<bool>(type: "boolean", nullable: false),
                    Source = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    Note = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: true),
                    RecordedByUserId = table.Column<Guid>(type: "uuid", nullable: true),
                    RecordedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ConsentRecords", x => x.Id);
                    table.ForeignKey(
                        name: "FK_ConsentRecords_Patients_PatientId",
                        column: x => x.PatientId,
                        principalTable: "Patients",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "EndoRecords",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    Tooth = table.Column<int>(type: "integer", nullable: false),
                    PulpJson = table.Column<string>(type: "jsonb", nullable: false),
                    PeriapicalJson = table.Column<string>(type: "jsonb", nullable: false),
                    Completed = table.Column<bool>(type: "boolean", nullable: false),
                    Notes = table.Column<string>(type: "character varying(2000)", maxLength: 2000, nullable: true),
                    CanalsJson = table.Column<string>(type: "jsonb", nullable: false),
                    SessionsJson = table.Column<string>(type: "jsonb", nullable: false),
                    xmin = table.Column<uint>(type: "xid", rowVersion: true, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    OrganizationId = table.Column<Guid>(type: "uuid", nullable: false),
                    PatientId = table.Column<Guid>(type: "uuid", nullable: false),
                    SeriesId = table.Column<Guid>(type: "uuid", nullable: false),
                    Revision = table.Column<int>(type: "integer", nullable: false),
                    PreviousVersionId = table.Column<Guid>(type: "uuid", nullable: true),
                    State = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    AuthorId = table.Column<Guid>(type: "uuid", nullable: false),
                    CorrectionReason = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    FinalizedById = table.Column<Guid>(type: "uuid", nullable: true),
                    FinalizedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_EndoRecords", x => x.Id);
                    table.ForeignKey(
                        name: "FK_EndoRecords_Patients_PatientId",
                        column: x => x.PatientId,
                        principalTable: "Patients",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "ImplantEvents",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    OrganizationId = table.Column<Guid>(type: "uuid", nullable: false),
                    PatientId = table.Column<Guid>(type: "uuid", nullable: false),
                    SeriesId = table.Column<Guid>(type: "uuid", nullable: false),
                    Sequence = table.Column<int>(type: "integer", nullable: false),
                    Stage = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: true),
                    Isq = table.Column<int>(type: "integer", nullable: true),
                    OccurredOn = table.Column<DateOnly>(type: "date", nullable: false),
                    Note = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    AuthorId = table.Column<Guid>(type: "uuid", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ImplantEvents", x => x.Id);
                    table.ForeignKey(
                        name: "FK_ImplantEvents_Patients_PatientId",
                        column: x => x.PatientId,
                        principalTable: "Patients",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "ImplantRecords",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    Tooth = table.Column<int>(type: "integer", nullable: false),
                    System = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    Diameter = table.Column<decimal>(type: "numeric(5,2)", precision: 5, scale: 2, nullable: true),
                    Length = table.Column<decimal>(type: "numeric(5,2)", precision: 5, scale: 2, nullable: true),
                    LotNumber = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: true),
                    InsertionTorque = table.Column<decimal>(type: "numeric(5,1)", precision: 5, scale: 1, nullable: true),
                    Notes = table.Column<string>(type: "character varying(2000)", maxLength: 2000, nullable: true),
                    xmin = table.Column<uint>(type: "xid", rowVersion: true, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    OrganizationId = table.Column<Guid>(type: "uuid", nullable: false),
                    PatientId = table.Column<Guid>(type: "uuid", nullable: false),
                    SeriesId = table.Column<Guid>(type: "uuid", nullable: false),
                    Revision = table.Column<int>(type: "integer", nullable: false),
                    PreviousVersionId = table.Column<Guid>(type: "uuid", nullable: true),
                    State = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    AuthorId = table.Column<Guid>(type: "uuid", nullable: false),
                    CorrectionReason = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    FinalizedById = table.Column<Guid>(type: "uuid", nullable: true),
                    FinalizedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ImplantRecords", x => x.Id);
                    table.ForeignKey(
                        name: "FK_ImplantRecords_Patients_PatientId",
                        column: x => x.PatientId,
                        principalTable: "Patients",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "MessageTemplates",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    OrganizationId = table.Column<Guid>(type: "uuid", nullable: false),
                    Kind = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    Language = table.Column<string>(type: "character varying(5)", maxLength: 5, nullable: false),
                    Body = table.Column<string>(type: "character varying(600)", maxLength: 600, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_MessageTemplates", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "MessagingSettings",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    OrganizationId = table.Column<Guid>(type: "uuid", nullable: false),
                    QuietStart = table.Column<TimeOnly>(type: "time without time zone", nullable: false),
                    QuietEnd = table.Column<TimeOnly>(type: "time without time zone", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_MessagingSettings", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "MfaPolicies",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    OrganizationId = table.Column<Guid>(type: "uuid", nullable: false),
                    Requirements = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: false),
                    GracePeriodDays = table.Column<int>(type: "integer", nullable: false),
                    xmin = table.Column<uint>(type: "xid", rowVersion: true, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_MfaPolicies", x => x.Id);
                    table.CheckConstraint("ck_mfa_policies_grace", "\"GracePeriodDays\" BETWEEN 0 AND 90");
                });

            migrationBuilder.CreateTable(
                name: "OrthoRecords",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    AngleRight = table.Column<string>(type: "character varying(8)", maxLength: 8, nullable: true),
                    AngleLeft = table.Column<string>(type: "character varying(8)", maxLength: 8, nullable: true),
                    Overjet = table.Column<decimal>(type: "numeric(5,2)", precision: 5, scale: 2, nullable: true),
                    Overbite = table.Column<decimal>(type: "numeric(5,2)", precision: 5, scale: 2, nullable: true),
                    CrowdingUpper = table.Column<decimal>(type: "numeric(5,2)", precision: 5, scale: 2, nullable: true),
                    CrowdingLower = table.Column<decimal>(type: "numeric(5,2)", precision: 5, scale: 2, nullable: true),
                    Appliance = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: true),
                    StartDate = table.Column<DateOnly>(type: "date", nullable: true),
                    PlannedEndDate = table.Column<DateOnly>(type: "date", nullable: true),
                    Notes = table.Column<string>(type: "character varying(2000)", maxLength: 2000, nullable: true),
                    xmin = table.Column<uint>(type: "xid", rowVersion: true, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    OrganizationId = table.Column<Guid>(type: "uuid", nullable: false),
                    PatientId = table.Column<Guid>(type: "uuid", nullable: false),
                    SeriesId = table.Column<Guid>(type: "uuid", nullable: false),
                    Revision = table.Column<int>(type: "integer", nullable: false),
                    PreviousVersionId = table.Column<Guid>(type: "uuid", nullable: true),
                    State = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    AuthorId = table.Column<Guid>(type: "uuid", nullable: false),
                    CorrectionReason = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    FinalizedById = table.Column<Guid>(type: "uuid", nullable: true),
                    FinalizedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_OrthoRecords", x => x.Id);
                    table.ForeignKey(
                        name: "FK_OrthoRecords_Patients_PatientId",
                        column: x => x.PatientId,
                        principalTable: "Patients",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "OrthoVisits",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    OrganizationId = table.Column<Guid>(type: "uuid", nullable: false),
                    PatientId = table.Column<Guid>(type: "uuid", nullable: false),
                    SeriesId = table.Column<Guid>(type: "uuid", nullable: false),
                    VisitDate = table.Column<DateOnly>(type: "date", nullable: false),
                    UpperWire = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: true),
                    LowerWire = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: true),
                    Notes = table.Column<string>(type: "character varying(2000)", maxLength: 2000, nullable: true),
                    AuthorId = table.Column<Guid>(type: "uuid", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_OrthoVisits", x => x.Id);
                    table.ForeignKey(
                        name: "FK_OrthoVisits_Patients_PatientId",
                        column: x => x.PatientId,
                        principalTable: "Patients",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "OutboxMessages",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    OrganizationId = table.Column<Guid>(type: "uuid", nullable: false),
                    PatientId = table.Column<Guid>(type: "uuid", nullable: false),
                    Channel = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    Kind = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    Language = table.Column<string>(type: "character varying(5)", maxLength: 5, nullable: false),
                    Address = table.Column<string>(type: "character varying(254)", maxLength: 254, nullable: false),
                    Body = table.Column<string>(type: "character varying(2000)", maxLength: 2000, nullable: false),
                    Status = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    IdempotencyKey = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    NotBefore = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    AppointmentId = table.Column<Guid>(type: "uuid", nullable: true),
                    VisitStartsAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    PreparedByUserId = table.Column<Guid>(type: "uuid", nullable: true),
                    StatusChangedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    StatusChangedByUserId = table.Column<Guid>(type: "uuid", nullable: true),
                    StatusReason = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: true),
                    xmin = table.Column<uint>(type: "xid", rowVersion: true, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_OutboxMessages", x => x.Id);
                    table.ForeignKey(
                        name: "FK_OutboxMessages_Appointments_AppointmentId",
                        column: x => x.AppointmentId,
                        principalTable: "Appointments",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_OutboxMessages_Patients_PatientId",
                        column: x => x.PatientId,
                        principalTable: "Patients",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "PatientDuplicateDismissals",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    OrganizationId = table.Column<Guid>(type: "uuid", nullable: false),
                    PatientAId = table.Column<Guid>(type: "uuid", nullable: false),
                    PatientBId = table.Column<Guid>(type: "uuid", nullable: false),
                    DismissedById = table.Column<Guid>(type: "uuid", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_PatientDuplicateDismissals", x => x.Id);
                    table.ForeignKey(
                        name: "FK_PatientDuplicateDismissals_Patients_PatientAId",
                        column: x => x.PatientAId,
                        principalTable: "Patients",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_PatientDuplicateDismissals_Patients_PatientBId",
                        column: x => x.PatientBId,
                        principalTable: "Patients",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "PatientMerges",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    OrganizationId = table.Column<Guid>(type: "uuid", nullable: false),
                    MasterPatientId = table.Column<Guid>(type: "uuid", nullable: false),
                    MergedPatientId = table.Column<Guid>(type: "uuid", nullable: false),
                    Reason = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: false),
                    MergedById = table.Column<Guid>(type: "uuid", nullable: false),
                    MergedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    FieldChanges = table.Column<string>(type: "text", nullable: false),
                    MergedWasArchived = table.Column<bool>(type: "boolean", nullable: false),
                    UndoneAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    UndoneById = table.Column<Guid>(type: "uuid", nullable: true),
                    UndoReason = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    xmin = table.Column<uint>(type: "xid", rowVersion: true, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_PatientMerges", x => x.Id);
                    table.ForeignKey(
                        name: "FK_PatientMerges_Patients_MasterPatientId",
                        column: x => x.MasterPatientId,
                        principalTable: "Patients",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_PatientMerges_Patients_MergedPatientId",
                        column: x => x.MergedPatientId,
                        principalTable: "Patients",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "PaymentAttributions",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    OrganizationId = table.Column<Guid>(type: "uuid", nullable: false),
                    InvoiceLineId = table.Column<Guid>(type: "uuid", nullable: false),
                    DentistId = table.Column<Guid>(type: "uuid", nullable: true),
                    Version = table.Column<int>(type: "integer", nullable: false),
                    Reason = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: true),
                    AssignedById = table.Column<Guid>(type: "uuid", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_PaymentAttributions", x => x.Id);
                    table.ForeignKey(
                        name: "FK_PaymentAttributions_InvoiceLines_InvoiceLineId",
                        column: x => x.InvoiceLineId,
                        principalTable: "InvoiceLines",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "PayrollMoneyShares",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    OrganizationId = table.Column<Guid>(type: "uuid", nullable: false),
                    RunId = table.Column<Guid>(type: "uuid", nullable: false),
                    InvoiceLineId = table.Column<Guid>(type: "uuid", nullable: false),
                    UserId = table.Column<Guid>(type: "uuid", nullable: false),
                    Amount = table.Column<decimal>(type: "numeric(18,2)", precision: 18, scale: 2, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_PayrollMoneyShares", x => x.Id);
                    table.ForeignKey(
                        name: "FK_PayrollMoneyShares_InvoiceLines_InvoiceLineId",
                        column: x => x.InvoiceLineId,
                        principalTable: "InvoiceLines",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_PayrollMoneyShares_PayrollRuns_RunId",
                        column: x => x.RunId,
                        principalTable: "PayrollRuns",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "PerioExams",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    ExamDate = table.Column<DateOnly>(type: "date", nullable: false),
                    Notes = table.Column<string>(type: "character varying(2000)", maxLength: 2000, nullable: true),
                    TeethJson = table.Column<string>(type: "jsonb", nullable: false),
                    xmin = table.Column<uint>(type: "xid", rowVersion: true, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    OrganizationId = table.Column<Guid>(type: "uuid", nullable: false),
                    PatientId = table.Column<Guid>(type: "uuid", nullable: false),
                    SeriesId = table.Column<Guid>(type: "uuid", nullable: false),
                    Revision = table.Column<int>(type: "integer", nullable: false),
                    PreviousVersionId = table.Column<Guid>(type: "uuid", nullable: true),
                    State = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    AuthorId = table.Column<Guid>(type: "uuid", nullable: false),
                    CorrectionReason = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    FinalizedById = table.Column<Guid>(type: "uuid", nullable: true),
                    FinalizedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_PerioExams", x => x.Id);
                    table.ForeignKey(
                        name: "FK_PerioExams_Patients_PatientId",
                        column: x => x.PatientId,
                        principalTable: "Patients",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "QueueBoards",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    OrganizationId = table.Column<Guid>(type: "uuid", nullable: false),
                    ClinicId = table.Column<Guid>(type: "uuid", nullable: false),
                    TokenHash = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: true),
                    IssuedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    IssuedByUserId = table.Column<Guid>(type: "uuid", nullable: true),
                    Title = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: true),
                    Languages = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                    ShowWait = table.Column<bool>(type: "boolean", nullable: false),
                    SoundDefault = table.Column<bool>(type: "boolean", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_QueueBoards", x => x.Id);
                    table.ForeignKey(
                        name: "FK_QueueBoards_Clinics_ClinicId",
                        column: x => x.ClinicId,
                        principalTable: "Clinics",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "QueueTickets",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    OrganizationId = table.Column<Guid>(type: "uuid", nullable: false),
                    ClinicId = table.Column<Guid>(type: "uuid", nullable: false),
                    AppointmentId = table.Column<Guid>(type: "uuid", nullable: false),
                    LocalDate = table.Column<DateOnly>(type: "date", nullable: false),
                    Number = table.Column<int>(type: "integer", nullable: false),
                    Code = table.Column<string>(type: "character varying(8)", maxLength: 8, nullable: false),
                    State = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    ArrivedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    CalledAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    FinishedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    ChairId = table.Column<Guid>(type: "uuid", nullable: true),
                    Place = table.Column<string>(type: "character varying(220)", maxLength: 220, nullable: true),
                    CallCount = table.Column<int>(type: "integer", nullable: false),
                    xmin = table.Column<uint>(type: "xid", rowVersion: true, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_QueueTickets", x => x.Id);
                    table.ForeignKey(
                        name: "FK_QueueTickets_Appointments_AppointmentId",
                        column: x => x.AppointmentId,
                        principalTable: "Appointments",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_QueueTickets_Clinics_ClinicId",
                        column: x => x.ClinicId,
                        principalTable: "Clinics",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "SterilizationRecalls",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    OrganizationId = table.Column<Guid>(type: "uuid", nullable: false),
                    CycleId = table.Column<Guid>(type: "uuid", nullable: false),
                    RecordedById = table.Column<Guid>(type: "uuid", nullable: false),
                    Reason = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SterilizationRecalls", x => x.Id);
                    table.ForeignKey(
                        name: "FK_SterilizationRecalls_SterilizationCycles_CycleId",
                        column: x => x.CycleId,
                        principalTable: "SterilizationCycles",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "SterilizationUses",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    OrganizationId = table.Column<Guid>(type: "uuid", nullable: false),
                    CycleId = table.Column<Guid>(type: "uuid", nullable: false),
                    AppointmentId = table.Column<Guid>(type: "uuid", nullable: false),
                    RecordedById = table.Column<Guid>(type: "uuid", nullable: false),
                    ReversesId = table.Column<Guid>(type: "uuid", nullable: true),
                    Reason = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SterilizationUses", x => x.Id);
                    table.ForeignKey(
                        name: "FK_SterilizationUses_Appointments_AppointmentId",
                        column: x => x.AppointmentId,
                        principalTable: "Appointments",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_SterilizationUses_SterilizationCycles_CycleId",
                        column: x => x.CycleId,
                        principalTable: "SterilizationCycles",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_SterilizationUses_SterilizationUses_ReversesId",
                        column: x => x.ReversesId,
                        principalTable: "SterilizationUses",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "TaskRuleSettings",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    OrganizationId = table.Column<Guid>(type: "uuid", nullable: false),
                    Kind = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                    Enabled = table.Column<bool>(type: "boolean", nullable: false),
                    Threshold = table.Column<int>(type: "integer", nullable: false),
                    Priority = table.Column<int>(type: "integer", nullable: false),
                    DueInDays = table.Column<int>(type: "integer", nullable: false),
                    AssigneeRole = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: true),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_TaskRuleSettings", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "CareTaskEvents",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    OrganizationId = table.Column<Guid>(type: "uuid", nullable: false),
                    TaskId = table.Column<Guid>(type: "uuid", nullable: false),
                    Type = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    ActorId = table.Column<Guid>(type: "uuid", nullable: true),
                    Text = table.Column<string>(type: "character varying(1000)", maxLength: 1000, nullable: true),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CareTaskEvents", x => x.Id);
                    table.ForeignKey(
                        name: "FK_CareTaskEvents_CareTasks_TaskId",
                        column: x => x.TaskId,
                        principalTable: "CareTasks",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "PatientMergeRows",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    OrganizationId = table.Column<Guid>(type: "uuid", nullable: false),
                    MergeId = table.Column<Guid>(type: "uuid", nullable: false),
                    EntityName = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false),
                    RowId = table.Column<Guid>(type: "uuid", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_PatientMergeRows", x => x.Id);
                    table.ForeignKey(
                        name: "FK_PatientMergeRows_PatientMerges_MergeId",
                        column: x => x.MergeId,
                        principalTable: "PatientMerges",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "QueueCalls",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    OrganizationId = table.Column<Guid>(type: "uuid", nullable: false),
                    TicketId = table.Column<Guid>(type: "uuid", nullable: false),
                    CalledAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    CalledByUserId = table.Column<Guid>(type: "uuid", nullable: true),
                    ChairId = table.Column<Guid>(type: "uuid", nullable: true),
                    Place = table.Column<string>(type: "character varying(220)", maxLength: 220, nullable: true),
                    IsRecall = table.Column<bool>(type: "boolean", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_QueueCalls", x => x.Id);
                    table.ForeignKey(
                        name: "FK_QueueCalls_QueueTickets_TicketId",
                        column: x => x.TicketId,
                        principalTable: "QueueTickets",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_TreatmentPlans_OrganizationId_CreatedAt",
                table: "TreatmentPlans",
                columns: new[] { "OrganizationId", "CreatedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_TreatmentPlanItems_OrganizationId_DoneAt",
                table: "TreatmentPlanItems",
                columns: new[] { "OrganizationId", "DoneAt" });

            migrationBuilder.CreateIndex(
                name: "IX_PayRules_OrganizationId_UserId_EffectiveFrom",
                table: "PayRules",
                columns: new[] { "OrganizationId", "UserId", "EffectiveFrom" });

            migrationBuilder.CreateIndex(
                name: "IX_PayRules_OrganizationId_UserId_EffectiveFrom_Version",
                table: "PayRules",
                columns: new[] { "OrganizationId", "UserId", "EffectiveFrom", "Version" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_Payments_OrganizationId_CreatedAt",
                table: "Payments",
                columns: new[] { "OrganizationId", "CreatedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_Patients_MergedIntoId",
                table: "Patients",
                column: "MergedIntoId");

            migrationBuilder.CreateIndex(
                name: "IX_Patients_OrganizationId_CreatedAt",
                table: "Patients",
                columns: new[] { "OrganizationId", "CreatedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_PatientFiles_AppointmentId",
                table: "PatientFiles",
                column: "AppointmentId");

            migrationBuilder.AddCheckConstraint(
                name: "ck_patient_files_tooth",
                table: "PatientFiles",
                sql: "\"ToothFdi\" IS NULL OR \"ToothFdi\" BETWEEN 11 AND 85");

            migrationBuilder.CreateIndex(
                name: "IX_PatientDocuments_OrganizationId_ReplacesId",
                table: "PatientDocuments",
                columns: new[] { "OrganizationId", "ReplacesId" },
                unique: true,
                filter: "\"ReplacesId\" IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_PatientDocuments_ReplacesId",
                table: "PatientDocuments",
                column: "ReplacesId");

            migrationBuilder.CreateIndex(
                name: "IX_Invoices_OrganizationId_IssuedAt",
                table: "Invoices",
                columns: new[] { "OrganizationId", "IssuedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_CareTaskEvents_OrganizationId_TaskId_CreatedAt",
                table: "CareTaskEvents",
                columns: new[] { "OrganizationId", "TaskId", "CreatedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_CareTaskEvents_TaskId",
                table: "CareTaskEvents",
                column: "TaskId");

            migrationBuilder.CreateIndex(
                name: "IX_CareTasks_OrganizationId_DedupKey",
                table: "CareTasks",
                columns: new[] { "OrganizationId", "DedupKey" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_CareTasks_OrganizationId_PatientId",
                table: "CareTasks",
                columns: new[] { "OrganizationId", "PatientId" });

            migrationBuilder.CreateIndex(
                name: "IX_CareTasks_OrganizationId_State_DueOn",
                table: "CareTasks",
                columns: new[] { "OrganizationId", "State", "DueOn" });

            migrationBuilder.CreateIndex(
                name: "IX_CareTasks_PatientId",
                table: "CareTasks",
                column: "PatientId");

            migrationBuilder.CreateIndex(
                name: "IX_ConsentRecords_OrganizationId_PatientId_RecordedAt",
                table: "ConsentRecords",
                columns: new[] { "OrganizationId", "PatientId", "RecordedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_ConsentRecords_PatientId",
                table: "ConsentRecords",
                column: "PatientId");

            migrationBuilder.CreateIndex(
                name: "IX_EndoRecords_OrganizationId_PatientId",
                table: "EndoRecords",
                columns: new[] { "OrganizationId", "PatientId" });

            migrationBuilder.CreateIndex(
                name: "IX_EndoRecords_OrganizationId_SeriesId_Revision",
                table: "EndoRecords",
                columns: new[] { "OrganizationId", "SeriesId", "Revision" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_EndoRecords_PatientId",
                table: "EndoRecords",
                column: "PatientId");

            migrationBuilder.CreateIndex(
                name: "IX_ImplantEvents_OrganizationId_PatientId",
                table: "ImplantEvents",
                columns: new[] { "OrganizationId", "PatientId" });

            migrationBuilder.CreateIndex(
                name: "IX_ImplantEvents_OrganizationId_SeriesId_Sequence",
                table: "ImplantEvents",
                columns: new[] { "OrganizationId", "SeriesId", "Sequence" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_ImplantEvents_PatientId",
                table: "ImplantEvents",
                column: "PatientId");

            migrationBuilder.CreateIndex(
                name: "IX_ImplantRecords_OrganizationId_PatientId",
                table: "ImplantRecords",
                columns: new[] { "OrganizationId", "PatientId" });

            migrationBuilder.CreateIndex(
                name: "IX_ImplantRecords_OrganizationId_SeriesId_Revision",
                table: "ImplantRecords",
                columns: new[] { "OrganizationId", "SeriesId", "Revision" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_ImplantRecords_PatientId",
                table: "ImplantRecords",
                column: "PatientId");

            migrationBuilder.CreateIndex(
                name: "IX_MessageTemplates_OrganizationId_Kind_Language",
                table: "MessageTemplates",
                columns: new[] { "OrganizationId", "Kind", "Language" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_MessagingSettings_OrganizationId",
                table: "MessagingSettings",
                column: "OrganizationId",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_MfaPolicies_OrganizationId",
                table: "MfaPolicies",
                column: "OrganizationId",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_OrthoRecords_OrganizationId_PatientId",
                table: "OrthoRecords",
                columns: new[] { "OrganizationId", "PatientId" });

            migrationBuilder.CreateIndex(
                name: "IX_OrthoRecords_OrganizationId_SeriesId_Revision",
                table: "OrthoRecords",
                columns: new[] { "OrganizationId", "SeriesId", "Revision" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_OrthoRecords_PatientId",
                table: "OrthoRecords",
                column: "PatientId");

            migrationBuilder.CreateIndex(
                name: "IX_OrthoVisits_OrganizationId_PatientId",
                table: "OrthoVisits",
                columns: new[] { "OrganizationId", "PatientId" });

            migrationBuilder.CreateIndex(
                name: "IX_OrthoVisits_OrganizationId_SeriesId",
                table: "OrthoVisits",
                columns: new[] { "OrganizationId", "SeriesId" });

            migrationBuilder.CreateIndex(
                name: "IX_OrthoVisits_PatientId",
                table: "OrthoVisits",
                column: "PatientId");

            migrationBuilder.CreateIndex(
                name: "IX_OutboxMessages_AppointmentId",
                table: "OutboxMessages",
                column: "AppointmentId");

            migrationBuilder.CreateIndex(
                name: "IX_OutboxMessages_OrganizationId_IdempotencyKey",
                table: "OutboxMessages",
                columns: new[] { "OrganizationId", "IdempotencyKey" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_OutboxMessages_OrganizationId_PatientId",
                table: "OutboxMessages",
                columns: new[] { "OrganizationId", "PatientId" });

            migrationBuilder.CreateIndex(
                name: "IX_OutboxMessages_OrganizationId_Status_CreatedAt",
                table: "OutboxMessages",
                columns: new[] { "OrganizationId", "Status", "CreatedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_OutboxMessages_PatientId",
                table: "OutboxMessages",
                column: "PatientId");

            migrationBuilder.CreateIndex(
                name: "IX_PatientDuplicateDismissals_OrganizationId_PatientAId_Patien~",
                table: "PatientDuplicateDismissals",
                columns: new[] { "OrganizationId", "PatientAId", "PatientBId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_PatientDuplicateDismissals_PatientAId",
                table: "PatientDuplicateDismissals",
                column: "PatientAId");

            migrationBuilder.CreateIndex(
                name: "IX_PatientDuplicateDismissals_PatientBId",
                table: "PatientDuplicateDismissals",
                column: "PatientBId");

            migrationBuilder.CreateIndex(
                name: "IX_PatientMergeRows_MergeId_EntityName",
                table: "PatientMergeRows",
                columns: new[] { "MergeId", "EntityName" });

            migrationBuilder.CreateIndex(
                name: "IX_PatientMerges_MasterPatientId",
                table: "PatientMerges",
                column: "MasterPatientId");

            migrationBuilder.CreateIndex(
                name: "IX_PatientMerges_MergedPatientId",
                table: "PatientMerges",
                column: "MergedPatientId",
                unique: true,
                filter: "\"UndoneAt\" IS NULL");

            migrationBuilder.CreateIndex(
                name: "IX_PatientMerges_OrganizationId_MergedAt",
                table: "PatientMerges",
                columns: new[] { "OrganizationId", "MergedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_PaymentAttributions_InvoiceLineId",
                table: "PaymentAttributions",
                column: "InvoiceLineId");

            migrationBuilder.CreateIndex(
                name: "IX_PaymentAttributions_OrganizationId_InvoiceLineId_Version",
                table: "PaymentAttributions",
                columns: new[] { "OrganizationId", "InvoiceLineId", "Version" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_PayrollMoneyShares_InvoiceLineId",
                table: "PayrollMoneyShares",
                column: "InvoiceLineId");

            migrationBuilder.CreateIndex(
                name: "IX_PayrollMoneyShares_OrganizationId_InvoiceLineId",
                table: "PayrollMoneyShares",
                columns: new[] { "OrganizationId", "InvoiceLineId" });

            migrationBuilder.CreateIndex(
                name: "IX_PayrollMoneyShares_OrganizationId_RunId_InvoiceLineId_UserId",
                table: "PayrollMoneyShares",
                columns: new[] { "OrganizationId", "RunId", "InvoiceLineId", "UserId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_PayrollMoneyShares_RunId",
                table: "PayrollMoneyShares",
                column: "RunId");

            migrationBuilder.CreateIndex(
                name: "IX_PerioExams_OrganizationId_PatientId",
                table: "PerioExams",
                columns: new[] { "OrganizationId", "PatientId" });

            migrationBuilder.CreateIndex(
                name: "IX_PerioExams_OrganizationId_SeriesId_Revision",
                table: "PerioExams",
                columns: new[] { "OrganizationId", "SeriesId", "Revision" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_PerioExams_PatientId",
                table: "PerioExams",
                column: "PatientId");

            migrationBuilder.CreateIndex(
                name: "IX_QueueBoards_ClinicId",
                table: "QueueBoards",
                column: "ClinicId");

            migrationBuilder.CreateIndex(
                name: "IX_QueueBoards_OrganizationId_ClinicId",
                table: "QueueBoards",
                columns: new[] { "OrganizationId", "ClinicId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_QueueBoards_TokenHash",
                table: "QueueBoards",
                column: "TokenHash",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_QueueCalls_OrganizationId_TicketId",
                table: "QueueCalls",
                columns: new[] { "OrganizationId", "TicketId" });

            migrationBuilder.CreateIndex(
                name: "IX_QueueCalls_TicketId",
                table: "QueueCalls",
                column: "TicketId");

            migrationBuilder.CreateIndex(
                name: "IX_QueueTickets_AppointmentId",
                table: "QueueTickets",
                column: "AppointmentId");

            migrationBuilder.CreateIndex(
                name: "IX_QueueTickets_ClinicId",
                table: "QueueTickets",
                column: "ClinicId");

            migrationBuilder.CreateIndex(
                name: "IX_QueueTickets_OrganizationId_AppointmentId_LocalDate",
                table: "QueueTickets",
                columns: new[] { "OrganizationId", "AppointmentId", "LocalDate" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_QueueTickets_OrganizationId_ClinicId_LocalDate_Number",
                table: "QueueTickets",
                columns: new[] { "OrganizationId", "ClinicId", "LocalDate", "Number" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_SterilizationRecalls_CycleId",
                table: "SterilizationRecalls",
                column: "CycleId");

            migrationBuilder.CreateIndex(
                name: "IX_SterilizationRecalls_OrganizationId_CycleId",
                table: "SterilizationRecalls",
                columns: new[] { "OrganizationId", "CycleId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_SterilizationUses_AppointmentId",
                table: "SterilizationUses",
                column: "AppointmentId");

            migrationBuilder.CreateIndex(
                name: "IX_SterilizationUses_CycleId",
                table: "SterilizationUses",
                column: "CycleId");

            migrationBuilder.CreateIndex(
                name: "IX_SterilizationUses_OrganizationId_AppointmentId",
                table: "SterilizationUses",
                columns: new[] { "OrganizationId", "AppointmentId" });

            migrationBuilder.CreateIndex(
                name: "IX_SterilizationUses_OrganizationId_CycleId",
                table: "SterilizationUses",
                columns: new[] { "OrganizationId", "CycleId" });

            migrationBuilder.CreateIndex(
                name: "IX_SterilizationUses_ReversesId",
                table: "SterilizationUses",
                column: "ReversesId",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_TaskRuleSettings_OrganizationId_Kind",
                table: "TaskRuleSettings",
                columns: new[] { "OrganizationId", "Kind" },
                unique: true);

            migrationBuilder.AddForeignKey(
                name: "FK_PatientDocuments_PatientDocuments_ReplacesId",
                table: "PatientDocuments",
                column: "ReplacesId",
                principalTable: "PatientDocuments",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_PatientFiles_Appointments_AppointmentId",
                table: "PatientFiles",
                column: "AppointmentId",
                principalTable: "Appointments",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_Patients_Patients_MergedIntoId",
                table: "Patients",
                column: "MergedIntoId",
                principalTable: "Patients",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            // Protection and backfill that EF Core cannot express.
            migrationBuilder.Sql(SpecialtySql.Up);
            migrationBuilder.Sql(QueueSql.Up);
            migrationBuilder.Sql(SecuritySql.Up);
            migrationBuilder.Sql(PatientMergeSql.Up);
            migrationBuilder.Sql(BackofficeSql.Up);
            migrationBuilder.Sql(CareTasksSql.Up);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(CareTasksSql.Down);
            migrationBuilder.Sql(BackofficeSql.Down);
            migrationBuilder.Sql(PatientMergeSql.Down);
            migrationBuilder.Sql(SecuritySql.Down);
            migrationBuilder.Sql(QueueSql.Down);
            migrationBuilder.Sql(SpecialtySql.Down);

            migrationBuilder.DropForeignKey(
                name: "FK_PatientDocuments_PatientDocuments_ReplacesId",
                table: "PatientDocuments");

            migrationBuilder.DropForeignKey(
                name: "FK_PatientFiles_Appointments_AppointmentId",
                table: "PatientFiles");

            migrationBuilder.DropForeignKey(
                name: "FK_Patients_Patients_MergedIntoId",
                table: "Patients");

            migrationBuilder.DropTable(
                name: "CareTaskEvents");

            migrationBuilder.DropTable(
                name: "ConsentRecords");

            migrationBuilder.DropTable(
                name: "EndoRecords");

            migrationBuilder.DropTable(
                name: "ImplantEvents");

            migrationBuilder.DropTable(
                name: "ImplantRecords");

            migrationBuilder.DropTable(
                name: "MessageTemplates");

            migrationBuilder.DropTable(
                name: "MessagingSettings");

            migrationBuilder.DropTable(
                name: "MfaPolicies");

            migrationBuilder.DropTable(
                name: "OrthoRecords");

            migrationBuilder.DropTable(
                name: "OrthoVisits");

            migrationBuilder.DropTable(
                name: "OutboxMessages");

            migrationBuilder.DropTable(
                name: "PatientDuplicateDismissals");

            migrationBuilder.DropTable(
                name: "PatientMergeRows");

            migrationBuilder.DropTable(
                name: "PaymentAttributions");

            migrationBuilder.DropTable(
                name: "PayrollMoneyShares");

            migrationBuilder.DropTable(
                name: "PerioExams");

            migrationBuilder.DropTable(
                name: "QueueBoards");

            migrationBuilder.DropTable(
                name: "QueueCalls");

            migrationBuilder.DropTable(
                name: "SterilizationRecalls");

            migrationBuilder.DropTable(
                name: "SterilizationUses");

            migrationBuilder.DropTable(
                name: "TaskRuleSettings");

            migrationBuilder.DropTable(
                name: "CareTasks");

            migrationBuilder.DropTable(
                name: "PatientMerges");

            migrationBuilder.DropTable(
                name: "QueueTickets");

            migrationBuilder.DropIndex(
                name: "IX_TreatmentPlans_OrganizationId_CreatedAt",
                table: "TreatmentPlans");

            migrationBuilder.DropIndex(
                name: "IX_TreatmentPlanItems_OrganizationId_DoneAt",
                table: "TreatmentPlanItems");

            migrationBuilder.DropIndex(
                name: "IX_PayRules_OrganizationId_UserId_EffectiveFrom",
                table: "PayRules");

            migrationBuilder.DropIndex(
                name: "IX_PayRules_OrganizationId_UserId_EffectiveFrom_Version",
                table: "PayRules");

            migrationBuilder.DropIndex(
                name: "IX_Payments_OrganizationId_CreatedAt",
                table: "Payments");

            migrationBuilder.DropIndex(
                name: "IX_Patients_MergedIntoId",
                table: "Patients");

            migrationBuilder.DropIndex(
                name: "IX_Patients_OrganizationId_CreatedAt",
                table: "Patients");

            migrationBuilder.DropIndex(
                name: "IX_PatientFiles_AppointmentId",
                table: "PatientFiles");

            migrationBuilder.DropCheckConstraint(
                name: "ck_patient_files_tooth",
                table: "PatientFiles");

            migrationBuilder.DropIndex(
                name: "IX_PatientDocuments_OrganizationId_ReplacesId",
                table: "PatientDocuments");

            migrationBuilder.DropIndex(
                name: "IX_PatientDocuments_ReplacesId",
                table: "PatientDocuments");

            migrationBuilder.DropIndex(
                name: "IX_Invoices_OrganizationId_IssuedAt",
                table: "Invoices");

            migrationBuilder.DropColumn(
                name: "Basis",
                table: "PayRules");

            migrationBuilder.DropColumn(
                name: "Reason",
                table: "PayRules");

            migrationBuilder.DropColumn(
                name: "Version",
                table: "PayRules");

            migrationBuilder.DropColumn(
                name: "MergedIntoId",
                table: "Patients");

            migrationBuilder.DropColumn(
                name: "AppointmentId",
                table: "PatientFiles");

            migrationBuilder.DropColumn(
                name: "Category",
                table: "PatientFiles");

            migrationBuilder.DropColumn(
                name: "Description",
                table: "PatientFiles");

            migrationBuilder.DropColumn(
                name: "ScanStatus",
                table: "PatientFiles");

            migrationBuilder.DropColumn(
                name: "TakenOn",
                table: "PatientFiles");

            migrationBuilder.DropColumn(
                name: "ToothFdi",
                table: "PatientFiles");

            migrationBuilder.DropColumn(
                name: "NeedsClinical",
                table: "PatientDocuments");

            migrationBuilder.DropColumn(
                name: "ReplacesId",
                table: "PatientDocuments");

            migrationBuilder.DropColumn(
                name: "HoldMinutes",
                table: "OnlineBookingSettings");

            migrationBuilder.DropColumn(
                name: "Reason",
                table: "AuditEntries");

            migrationBuilder.CreateIndex(
                name: "IX_PayRules_OrganizationId_UserId_EffectiveFrom",
                table: "PayRules",
                columns: new[] { "OrganizationId", "UserId", "EffectiveFrom" },
                unique: true);
        }
    }
}
