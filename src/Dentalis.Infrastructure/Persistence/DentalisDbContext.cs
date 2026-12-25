using Dentalis.Domain.Finance;
using Dentalis.Application;
using Dentalis.Application.Abstractions;
using Dentalis.Domain.Clinical;
using Dentalis.Domain.Documents;
using Dentalis.Domain.Inventory;
using Dentalis.Domain.Common;
using Dentalis.Domain.Organizations;
using Dentalis.Domain.Patients;
using Dentalis.Domain.Scheduling;
using Dentalis.Domain.Security;
using Dentalis.Infrastructure.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Npgsql;

namespace Dentalis.Infrastructure.Persistence;

public sealed partial class DentalisDbContext(DbContextOptions<DentalisDbContext> options, ITenantContext tenant, TimeProvider clock)
    : IdentityDbContext<AppUser, AppRole, Guid>(options), IAppDbContext
{
    public DbSet<Organization> Organizations => Set<Organization>();
    public DbSet<Clinic> Clinics => Set<Clinic>();
    public DbSet<Patient> Patients => Set<Patient>();
    public DbSet<Appointment> Appointments => Set<Appointment>();
    public DbSet<AuditEntry> AuditEntries => Set<AuditEntry>();
    public DbSet<MedicalRecord> MedicalRecords => Set<MedicalRecord>();
    public DbSet<MedicalRecordVersion> MedicalRecordVersions => Set<MedicalRecordVersion>();
    public DbSet<ToothEntry> ToothEntries => Set<ToothEntry>();
    public DbSet<WaitlistEntry> Waitlist => Set<WaitlistEntry>();
    public DbSet<Room> Rooms => Set<Room>();
    public DbSet<Chair> Chairs => Set<Chair>();
    public DbSet<HealthItem> HealthItems => Set<HealthItem>();
    public DbSet<TreatmentPlan> TreatmentPlans => Set<TreatmentPlan>();
    public DbSet<TreatmentPlanItem> TreatmentPlanItems => Set<TreatmentPlanItem>();
    public DbSet<StockItem> StockItems => Set<StockItem>();
    public DbSet<StockBatch> StockBatches => Set<StockBatch>();
    public DbSet<StockMovement> StockMovements => Set<StockMovement>();
    public DbSet<PatientFile> PatientFiles => Set<PatientFile>();
    public DbSet<Invoice> Invoices => Set<Invoice>();
    public DbSet<InvoiceLine> InvoiceLines => Set<InvoiceLine>();
    public DbSet<Payment> Payments => Set<Payment>();
    public DbSet<CashShift> CashShifts => Set<CashShift>();
    public DbSet<Equipment> Equipment => Set<Equipment>();
    public DbSet<SterilizationCycle> SterilizationCycles => Set<SterilizationCycle>();
    public DbSet<LabOrder> LabOrders => Set<LabOrder>();
    public DbSet<Expense> Expenses => Set<Expense>();
    public DbSet<OnlineBookingSettings> OnlineBookingSettings => Set<OnlineBookingSettings>();
    public DbSet<BookingRequest> BookingRequests => Set<BookingRequest>();
    public DbSet<DocumentTemplate> DocumentTemplates => Set<DocumentTemplate>();
    public DbSet<PatientDocument> PatientDocuments => Set<PatientDocument>();
    public DbSet<PayRule> PayRules => Set<PayRule>();
    public DbSet<PayrollRun> PayrollRuns => Set<PayrollRun>();
    public DbSet<PayrollLine> PayrollLines => Set<PayrollLine>();

    /// <summary>Referenced by global query filters; evaluated per context instance. Guid.Empty matches nothing.</summary>
    private Guid CurrentOrganizationId => tenant.OrganizationId ?? Guid.Empty;

    public Task<IDbContextTransaction> BeginTransactionAsync(CancellationToken ct = default) => Database.BeginTransactionAsync(ct);

    protected override void OnModelCreating(ModelBuilder b)
    {
        base.OnModelCreating(b);
        b.HasPostgresExtension("pg_trgm");
        b.HasPostgresExtension("btree_gist");
        b.HasSequence<long>("patient_number_seq");

        b.Entity<AppUser>(e =>
        {
            e.Property(x => x.FullName).HasMaxLength(200);
            e.Property(x => x.JobTitle).HasMaxLength(100);
            e.Property(x => x.Specialization).HasMaxLength(100);
            e.Property(x => x.Phone).HasMaxLength(40);
            e.Property(x => x.Bio).HasMaxLength(1000);
            e.Property(x => x.Color).HasMaxLength(16);
            e.Property(x => x.Language).HasMaxLength(5);
            e.HasIndex(x => x.OrganizationId);
        });

        b.Entity<Organization>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(200);
            e.Property(x => x.CountryCode).HasMaxLength(2);
            e.Property(x => x.CurrencyCode).HasMaxLength(3);
            e.Property(x => x.TimeZoneId).HasMaxLength(64);
            e.Property(x => x.DefaultLocale).HasMaxLength(5);
            e.Property<uint>("xmin").IsRowVersion();
            e.HasQueryFilter(o => o.Id == CurrentOrganizationId);
        });

        b.Entity<Clinic>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(200);
            e.Property(x => x.Address).HasMaxLength(300);
            e.Property(x => x.Phone).HasMaxLength(40);
            e.Property(x => x.Email).HasMaxLength(200);
            e.Property<uint>("xmin").IsRowVersion();
            e.HasOne<Organization>().WithMany().HasForeignKey(x => x.OrganizationId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => x.OrganizationId).HasFilter("\"IsPrimary\"").IsUnique();
            e.HasQueryFilter(x => x.OrganizationId == CurrentOrganizationId);
        });

        b.Entity<Patient>(e =>
        {
            e.Property(x => x.LastName).HasMaxLength(100);
            e.Property(x => x.FirstName).HasMaxLength(100);
            e.Property(x => x.MiddleName).HasMaxLength(100);
            e.Property(x => x.Phone).HasMaxLength(40);
            e.Property(x => x.Email).HasMaxLength(200);
            e.Property(x => x.Address).HasMaxLength(300);
            e.Property(x => x.Note).HasMaxLength(2000);
            e.Property(x => x.SearchText).HasMaxLength(500);
            e.Property(x => x.Sex).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.Number).HasDefaultValueSql("nextval('\"patient_number_seq\"')").ValueGeneratedOnAdd();
            e.Property<uint>("xmin").IsRowVersion();
            e.HasOne<Clinic>().WithMany().HasForeignKey(x => x.ClinicId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => new { x.OrganizationId, x.Number }).IsUnique();
            e.HasIndex(x => new { x.OrganizationId, x.LastName, x.FirstName });
            e.HasIndex(x => x.SearchText).HasMethod("gin").HasOperators("gin_trgm_ops");
            e.HasQueryFilter(x => x.OrganizationId == CurrentOrganizationId);
        });

        b.Entity<Appointment>(e =>
        {
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.Reason).HasMaxLength(500);
            e.Property(x => x.CancellationReason).HasMaxLength(500);
            e.Property<uint>("xmin").IsRowVersion();
            e.HasOne<Patient>().WithMany().HasForeignKey(x => x.PatientId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<Clinic>().WithMany().HasForeignKey(x => x.ClinicId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<Chair>().WithMany().HasForeignKey(x => x.ChairId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => new { x.OrganizationId, x.StartsAt });
            e.HasIndex(x => new { x.DentistId, x.StartsAt });
            e.ToTable(t => t.HasCheckConstraint("ck_appointments_time", "\"EndsAt\" > \"StartsAt\""));
            e.Ignore(x => x.IsActive);
            e.HasQueryFilter(x => x.OrganizationId == CurrentOrganizationId);
        });

        b.Entity<AuditEntry>(e =>
        {
            e.Property(x => x.Action).HasMaxLength(100);
            e.Property(x => x.EntityType).HasMaxLength(100);
            e.Property(x => x.EntityId).HasMaxLength(64);
            e.Property(x => x.IpAddress).HasMaxLength(64);
            e.HasIndex(x => new { x.OrganizationId, x.OccurredAt });
            e.HasQueryFilter(x => x.OrganizationId == CurrentOrganizationId);
        });

        b.Entity<MedicalRecord>(e =>
        {
            e.Property(x => x.Type).HasConversion<string>().HasMaxLength(24);
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.ArchiveReason).HasMaxLength(500);
            e.Property<uint>("xmin").IsRowVersion();
            e.HasOne<Patient>().WithMany().HasForeignKey(x => x.PatientId).OnDelete(DeleteBehavior.Restrict);
            e.HasMany(x => x.Versions).WithOne().HasForeignKey(v => v.MedicalRecordId).OnDelete(DeleteBehavior.Restrict);
            e.Navigation(x => x.Versions).UsePropertyAccessMode(PropertyAccessMode.Field);
            e.Ignore(x => x.Current);
            e.HasIndex(x => new { x.OrganizationId, x.PatientId, x.CreatedAt });
            e.HasQueryFilter(x => x.OrganizationId == CurrentOrganizationId);
        });

        b.Entity<MedicalRecordVersion>(e =>
        {
            e.Property(x => x.Title).HasMaxLength(MedicalRecord.MaxTitle);
            e.Property(x => x.Content).HasMaxLength(MedicalRecord.MaxContent);
            e.Property(x => x.Reason).HasMaxLength(500);
            e.Property(x => x.State).HasConversion<string>().HasMaxLength(16);
            e.HasIndex(x => new { x.MedicalRecordId, x.Number }).IsUnique();
            e.HasQueryFilter(x => x.OrganizationId == CurrentOrganizationId);
        });

        b.Entity<ToothEntry>(e =>
        {
            e.Property(x => x.Kind).HasConversion<string>().HasMaxLength(24);
            e.Property(x => x.Surfaces).HasConversion<int>();
            e.Property(x => x.Code).HasMaxLength(64);
            e.Property(x => x.Note).HasMaxLength(1000);
            e.Property(x => x.ResolutionReason).HasMaxLength(500);
            e.Ignore(x => x.IsActive);
            e.HasOne<Patient>().WithMany().HasForeignKey(x => x.PatientId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => new { x.OrganizationId, x.PatientId, x.ToothNumber });
            e.ToTable(t => t.HasCheckConstraint("ck_tooth_entries_tooth", "\"ToothNumber\" BETWEEN 11 AND 85"));
            e.HasQueryFilter(x => x.OrganizationId == CurrentOrganizationId);
        });

        b.Entity<HealthItem>(e =>
        {
            e.Property(x => x.Kind).HasConversion<string>().HasMaxLength(24);
            e.Property(x => x.Severity).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.Name).HasMaxLength(200);
            e.Property(x => x.Note).HasMaxLength(1000);
            e.Property(x => x.ResolutionReason).HasMaxLength(500);
            e.Ignore(x => x.IsActive);
            e.HasOne<Patient>().WithMany().HasForeignKey(x => x.PatientId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => new { x.OrganizationId, x.PatientId });
            e.HasQueryFilter(x => x.OrganizationId == CurrentOrganizationId);
        });

        b.Entity<WaitlistEntry>(e =>
        {
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.Note).HasMaxLength(500);
            e.Property(x => x.RemovalReason).HasMaxLength(500);
            e.HasOne<Patient>().WithMany().HasForeignKey(x => x.PatientId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => new { x.OrganizationId, x.Status });
            e.HasIndex(x => x.PatientId).IsUnique().HasFilter("\"Status\" = 'Waiting'");
            e.HasQueryFilter(x => x.OrganizationId == CurrentOrganizationId);
        });
        b.Entity<Room>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(100);
            e.HasOne<Clinic>().WithMany().HasForeignKey(x => x.ClinicId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => new { x.OrganizationId, x.ClinicId });
            e.HasQueryFilter(x => x.OrganizationId == CurrentOrganizationId);
        });
        b.Entity<Chair>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(100);
            e.HasOne<Room>().WithMany().HasForeignKey(x => x.RoomId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => new { x.OrganizationId, x.RoomId });
            e.HasQueryFilter(x => x.OrganizationId == CurrentOrganizationId);
        });
        b.Entity<TreatmentPlan>(e =>
        {
            e.Property(x => x.Title).HasMaxLength(200);
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.ConsentGivenBy).HasMaxLength(200);
            e.Property(x => x.DeclineReason).HasMaxLength(500);
            e.HasOne<Patient>().WithMany().HasForeignKey(x => x.PatientId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => new { x.OrganizationId, x.PatientId });
            e.HasQueryFilter(x => x.OrganizationId == CurrentOrganizationId);
        });
        b.Entity<TreatmentPlanItem>(e =>
        {
            e.Property(x => x.Description).HasMaxLength(300);
            e.Property(x => x.Price).HasPrecision(18, 2);
            e.HasOne<TreatmentPlan>().WithMany().HasForeignKey(x => x.PlanId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => new { x.OrganizationId, x.PlanId });
            e.ToTable(t => t.HasCheckConstraint("ck_plan_items_price", "\"Price\" >= 0"));
            e.HasQueryFilter(x => x.OrganizationId == CurrentOrganizationId);
        });

        b.Entity<StockItem>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(200);
            e.Property(x => x.Unit).HasMaxLength(16);
            e.Property(x => x.MinLevel).HasPrecision(18, 3);
            e.HasIndex(x => new { x.OrganizationId, x.Name });
            e.HasQueryFilter(x => x.OrganizationId == CurrentOrganizationId);
        });
        b.Entity<StockBatch>(e =>
        {
            e.Property(x => x.BatchNumber).HasMaxLength(64);
            e.Property(x => x.Received).HasPrecision(18, 3);
            e.Property(x => x.Remaining).HasPrecision(18, 3);
            e.Property(x => x.UnitCost).HasPrecision(18, 2);
            e.Property<uint>("xmin").IsRowVersion();
            e.HasOne<StockItem>().WithMany().HasForeignKey(x => x.ItemId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => new { x.OrganizationId, x.ItemId, x.ExpiresOn });
            e.ToTable(t => t.HasCheckConstraint("ck_stock_batches_remaining", "\"Remaining\" >= 0 AND \"Remaining\" <= \"Received\""));
            e.HasQueryFilter(x => x.OrganizationId == CurrentOrganizationId);
        });
        b.Entity<StockMovement>(e =>
        {
            e.Property(x => x.Kind).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.Quantity).HasPrecision(18, 3);
            e.Property(x => x.Reason).HasMaxLength(500);
            e.HasOne<StockItem>().WithMany().HasForeignKey(x => x.ItemId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<StockBatch>().WithMany().HasForeignKey(x => x.BatchId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => new { x.OrganizationId, x.ItemId, x.CreatedAt });
            e.HasQueryFilter(x => x.OrganizationId == CurrentOrganizationId);
        });

        b.Entity<PatientFile>(e =>
        {
            e.Property(x => x.FileName).HasMaxLength(PatientFile.MaxName);
            e.Property(x => x.ContentType).HasMaxLength(64);
            e.Property(x => x.Sha256).HasMaxLength(64);
            e.Property(x => x.ArchiveReason).HasMaxLength(500);
            e.HasOne<Patient>().WithMany().HasForeignKey(x => x.PatientId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => new { x.OrganizationId, x.PatientId });
            e.HasIndex(x => x.StorageKey).IsUnique();
            e.HasQueryFilter(x => x.OrganizationId == CurrentOrganizationId);
        });

        b.Entity<Invoice>(e =>
        {
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.Currency).HasMaxLength(3).IsFixedLength();
            e.Property(x => x.Total).HasPrecision(18, 2);
            e.Property(x => x.VoidReason).HasMaxLength(500);
            e.Property<uint>("xmin").IsRowVersion();
            e.HasOne<Patient>().WithMany().HasForeignKey(x => x.PatientId).OnDelete(DeleteBehavior.Restrict);
            e.HasMany(x => x.Lines).WithOne().HasForeignKey(l => l.InvoiceId).OnDelete(DeleteBehavior.Restrict);
            e.Navigation(x => x.Lines).UsePropertyAccessMode(PropertyAccessMode.Field);
            e.HasIndex(x => new { x.OrganizationId, x.Number }).IsUnique();
            e.HasIndex(x => new { x.OrganizationId, x.PatientId });
            e.ToTable(t => t.HasCheckConstraint("ck_invoices_total", "\"Total\" >= 0"));
            e.HasQueryFilter(x => x.OrganizationId == CurrentOrganizationId);
        });

        b.Entity<InvoiceLine>(e =>
        {
            e.Property(x => x.Description).HasMaxLength(300);
            e.Property(x => x.Quantity).HasPrecision(10, 2);
            e.Property(x => x.UnitPrice).HasPrecision(18, 2);
            e.Ignore(x => x.Total);
            e.ToTable(t => t.HasCheckConstraint("ck_invoice_lines_amounts", "\"Quantity\" > 0 AND \"UnitPrice\" >= 0"));
            e.HasQueryFilter(x => x.OrganizationId == CurrentOrganizationId);
        });

        b.Entity<Payment>(e =>
        {
            e.Property(x => x.Kind).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.Method).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.Amount).HasPrecision(18, 2);
            e.Property(x => x.IdempotencyKey).HasMaxLength(64);
            e.Property(x => x.Reason).HasMaxLength(500);
            e.HasOne<Invoice>().WithMany().HasForeignKey(x => x.InvoiceId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => new { x.OrganizationId, x.IdempotencyKey }).IsUnique();
            e.HasIndex(x => new { x.OrganizationId, x.ReversesPaymentId }).IsUnique().HasFilter("\"ReversesPaymentId\" IS NOT NULL");
            e.HasIndex(x => x.InvoiceId);
            e.ToTable(t => t.HasCheckConstraint("ck_payments_amount", "\"Amount\" > 0"));
            e.HasQueryFilter(x => x.OrganizationId == CurrentOrganizationId);
        });
        b.Entity<CashShift>(e =>
        {
            e.Property<uint>("xmin").IsRowVersion();
            e.Property(x => x.OpeningAmount).HasPrecision(18, 2);
            e.Property(x => x.ExpectedAmount).HasPrecision(18, 2);
            e.Property(x => x.CountedAmount).HasPrecision(18, 2);
            e.Property(x => x.Note).HasMaxLength(500);
            e.HasIndex(x => x.OrganizationId).IsUnique().HasFilter("\"ClosedAt\" IS NULL");
            e.HasIndex(x => new { x.OrganizationId, x.OpenedAt });
            e.ToTable(t => t.HasCheckConstraint("ck_cashshifts_amounts", "\"OpeningAmount\" >= 0 AND (\"CountedAmount\" IS NULL OR \"CountedAmount\" >= 0)"));
            e.HasQueryFilter(x => x.OrganizationId == CurrentOrganizationId);
        });
        b.Entity<Expense>(e =>
        {
            e.Property<uint>("xmin").IsRowVersion();
            e.Property(x => x.Category).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.Method).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.Amount).HasPrecision(18, 2);
            e.Property(x => x.Description).HasMaxLength(300);
            e.Property(x => x.VoidReason).HasMaxLength(500);
            e.HasOne<CashShift>().WithMany().HasForeignKey(x => x.ShiftId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => new { x.OrganizationId, x.SpentAt });
            e.HasIndex(x => x.ShiftId);
            e.ToTable(t => t.HasCheckConstraint("ck_expenses_amount", "\"Amount\" > 0"));
            e.HasQueryFilter(x => x.OrganizationId == CurrentOrganizationId);
        });
        b.Entity<Equipment>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(150);
            e.Property(x => x.Kind).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.SerialNumber).HasMaxLength(80);
            e.HasIndex(x => new { x.OrganizationId, x.IsActive });
            e.HasQueryFilter(x => x.OrganizationId == CurrentOrganizationId);
        });
        b.Entity<SterilizationCycle>(e =>
        {
            e.Property(x => x.BatchCode).HasMaxLength(60);
            e.Property(x => x.Program).HasMaxLength(60);
            e.Property(x => x.Note).HasMaxLength(500);
            e.HasOne<Equipment>().WithMany().HasForeignKey(x => x.EquipmentId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => new { x.OrganizationId, x.BatchCode }).IsUnique();
            e.HasIndex(x => new { x.OrganizationId, x.RunAt });
            e.HasQueryFilter(x => x.OrganizationId == CurrentOrganizationId);
        });
        b.Entity<LabOrder>(e =>
        {
            e.Property(x => x.LabName).HasMaxLength(150);
            e.Property(x => x.WorkType).HasMaxLength(150);
            e.Property(x => x.Cost).HasPrecision(18, 2);
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.CancelReason).HasMaxLength(500);
            e.HasOne<Patient>().WithMany().HasForeignKey(x => x.PatientId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => new { x.OrganizationId, x.Status, x.DueOn });
            e.HasQueryFilter(x => x.OrganizationId == CurrentOrganizationId);
        });
        b.Entity<OnlineBookingSettings>(e =>
        {
            e.Property<uint>("xmin").IsRowVersion();
            e.Property(x => x.Slug).HasMaxLength(60);
            e.Property(x => x.Message).HasMaxLength(500);
            e.HasIndex(x => x.Slug).IsUnique();
            e.HasIndex(x => x.OrganizationId).IsUnique();
            e.HasQueryFilter(x => x.OrganizationId == CurrentOrganizationId);
        });
        b.Entity<BookingRequest>(e =>
        {
            e.Property<uint>("xmin").IsRowVersion();
            e.Property(x => x.LastName).HasMaxLength(100);
            e.Property(x => x.FirstName).HasMaxLength(100);
            e.Property(x => x.Phone).HasMaxLength(40);
            e.Property(x => x.PhoneDigits).HasMaxLength(20);
            e.Property(x => x.Comment).HasMaxLength(300);
            e.Property(x => x.Reference).HasMaxLength(16);
            e.Property(x => x.DeclineReason).HasMaxLength(500);
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(16);
            e.HasOne<Patient>().WithMany().HasForeignKey(x => x.PatientId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<Appointment>().WithMany().HasForeignKey(x => x.AppointmentId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => new { x.OrganizationId, x.Status, x.StartsAt });
            e.HasIndex(x => new { x.OrganizationId, x.PhoneDigits, x.CreatedAt });
            e.HasIndex(x => new { x.OrganizationId, x.Reference }).IsUnique();
            e.HasQueryFilter(x => x.OrganizationId == CurrentOrganizationId);
        });
        b.Entity<DocumentTemplate>(e =>
        {
            e.Property<uint>("xmin").IsRowVersion();
            e.Ignore(x => x.IsApproved);
            e.Property(x => x.Kind).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.Title).HasMaxLength(200);
            e.Property(x => x.Body).HasMaxLength(DocumentTemplate.MaxBody);
            e.Property(x => x.Language).HasMaxLength(2);
            e.Property(x => x.StarterKey).HasMaxLength(60);
            e.HasIndex(x => new { x.OrganizationId, x.StarterKey, x.Language }).IsUnique();
            e.HasQueryFilter(x => x.OrganizationId == CurrentOrganizationId);
        });
        b.Entity<PatientDocument>(e =>
        {
            e.Property<uint>("xmin").IsRowVersion();
            e.Property(x => x.Kind).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.Title).HasMaxLength(200);
            e.Property(x => x.Language).HasMaxLength(2);
            e.Property(x => x.SignedBy).HasMaxLength(200);
            e.Property(x => x.VoidReason).HasMaxLength(500);
            e.HasOne<Patient>().WithMany().HasForeignKey(x => x.PatientId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<DocumentTemplate>().WithMany().HasForeignKey(x => x.TemplateId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<TreatmentPlan>().WithMany().HasForeignKey(x => x.PlanId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => new { x.OrganizationId, x.PatientId, x.CreatedAt });
            e.HasQueryFilter(x => x.OrganizationId == CurrentOrganizationId);
        });
        b.Entity<PayRule>(e =>
        {
            e.Property(x => x.Percent).HasPrecision(5, 2);
            e.Property(x => x.FixedAmount).HasPrecision(18, 2);
            e.HasIndex(x => new { x.OrganizationId, x.UserId, x.EffectiveFrom }).IsUnique();
            e.ToTable(t => t.HasCheckConstraint("ck_pay_rules_range", "\"Percent\" BETWEEN 0 AND 100 AND \"FixedAmount\" >= 0"));
            e.HasQueryFilter(x => x.OrganizationId == CurrentOrganizationId);
        });
        b.Entity<PayrollRun>(e =>
        {
            e.Property<uint>("xmin").IsRowVersion();
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.Note).HasMaxLength(500);
            e.Property(x => x.CloseReason).HasMaxLength(500);
            e.HasIndex(x => new { x.OrganizationId, x.PeriodStart });
            e.ToTable(t => t.HasCheckConstraint("ck_payroll_runs_period", "\"PeriodEnd\" >= \"PeriodStart\""));
            e.HasQueryFilter(x => x.OrganizationId == CurrentOrganizationId);
        });
        b.Entity<PayrollLine>(e =>
        {
            e.Ignore(x => x.Signed);
            e.Property(x => x.EmployeeName).HasMaxLength(200);
            e.Property(x => x.Kind).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.Amount).HasPrecision(18, 2);
            e.Property(x => x.BaseAmount).HasPrecision(18, 2);
            e.Property(x => x.Percent).HasPrecision(5, 2);
            e.Property(x => x.Note).HasMaxLength(300);
            e.HasOne<PayrollRun>().WithMany().HasForeignKey(x => x.RunId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => new { x.OrganizationId, x.RunId });
            e.ToTable(t => t.HasCheckConstraint("ck_payroll_lines_amount", "\"Amount\" >= 0"));
            e.HasQueryFilter(x => x.OrganizationId == CurrentOrganizationId);
        });
        ConfigureModules(b);
    }

    /// <summary>The only fields of an issued document that may change after it was created.</summary>
    private static readonly HashSet<string> DocumentMarks =
    [
        nameof(PatientDocument.Status), nameof(PatientDocument.SignedBy), nameof(PatientDocument.SignedAt), nameof(PatientDocument.SignatureRecordedById),
        nameof(PatientDocument.VoidReason), nameof(PatientDocument.VoidedById), nameof(PatientDocument.VoidedAt), nameof(Entity.UpdatedAt),
    ];

    public override Task<int> SaveChangesAsync(CancellationToken ct = default) => SaveCoreAsync(ct);

    private async Task<int> SaveCoreAsync(CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        foreach (var entry in ChangeTracker.Entries())
        {
            if (entry.Entity is Entity e)
            {
                if (entry.State == EntityState.Added) { e.CreatedAt = now; e.UpdatedAt = now; }
                else if (entry.State == EntityState.Modified) e.UpdatedAt = now;
            }
            if (entry.Entity is ITenantOwned o2 && entry.State is EntityState.Added or EntityState.Modified)
            {
                if (tenant.OrganizationId is { } current)
                {
                    if (entry.State == EntityState.Added && o2.OrganizationId == Guid.Empty) o2.OrganizationId = current;
                    else if (o2.OrganizationId != current)
                        throw new ForbiddenException("Cross-tenant write blocked.");
                }
                else if (o2.OrganizationId == Guid.Empty)
                    throw new ForbiddenException("Tenant is required for this write.");
            }
            // Audit trail is append-only.
            if (entry.Entity is AuditEntry && entry.State is EntityState.Modified or EntityState.Deleted)
                throw new InvalidOperationException("Audit entries are immutable.");
            // Approved medical content is immutable; corrections are new versions.
            if (entry.Entity is MedicalRecordVersion &&entry.State is EntityState.Modified or EntityState.Deleted
                && (entry.State == EntityState.Deleted || entry.OriginalValues.GetValue<VersionState>(nameof(MedicalRecordVersion.State)) != VersionState.Draft))
                throw new InvalidOperationException("An approved record version is immutable.");
            // Posted financial data is immutable: ledger rows and lines never change; invoices are never deleted.
            if (entry.Entity is Payment or InvoiceLine && entry.State is EntityState.Modified or EntityState.Deleted)
                throw new InvalidOperationException("Posted financial records are immutable.");
            if (entry.Entity is Invoice && entry.State == EntityState.Deleted)
                throw new InvalidOperationException("Invoices are never deleted.");
            if (entry.Entity is CashShift && entry.State == EntityState.Deleted)
                throw new InvalidOperationException("Cash shifts are never deleted.");
            if (entry.Entity is CashShift && entry.State == EntityState.Modified && entry.OriginalValues.GetValue<DateTimeOffset?>(nameof(CashShift.ClosedAt)) is not null)
                throw new InvalidOperationException("A closed cash shift is immutable.");
            if (entry.Entity is Expense && entry.State == EntityState.Deleted)
                throw new InvalidOperationException("Expenses are never deleted; void them with a reason.");
            if (entry.Entity is SterilizationCycle && entry.State is EntityState.Modified or EntityState.Deleted)
                throw new InvalidOperationException("Sterilisation records are immutable.");
            if (entry.Entity is Dentalis.Domain.Inventory.Equipment or LabOrder && entry.State == EntityState.Deleted)
                throw new InvalidOperationException("Equipment and lab orders are archived or closed, never deleted.");
            if (entry.Entity is TreatmentPlanItem && entry.State == EntityState.Deleted && entry.Context.Set<TreatmentPlan>().IgnoreQueryFilters().Any(p => p.Id == ((TreatmentPlanItem)entry.Entity).PlanId && p.Status != PlanStatus.Draft))
                throw new InvalidOperationException("Items of a proposed or accepted plan cannot be removed.");
            if (entry.Entity is StockMovement && entry.State is EntityState.Modified or EntityState.Deleted)
                throw new InvalidOperationException("The stock journal is immutable.");
            if (entry.Entity is StockBatch or StockItem && entry.State == EntityState.Deleted)
                throw new InvalidOperationException("Stock records are never deleted.");
            if (entry.Entity is MedicalRecord or ToothEntry or PatientFile or HealthItem or TreatmentPlan or Room or Chair or WaitlistEntry && entry.State == EntityState.Deleted)
                throw new InvalidOperationException("Clinical records are never deleted.");
            if (entry.Entity is DocumentTemplate or BookingRequest or Dentalis.Domain.Scheduling.OnlineBookingSettings && entry.State == EntityState.Deleted)
                throw new InvalidOperationException("Form templates and booking requests are never deleted.");
            // An issued document is a snapshot of what the patient was given: only its signature and void marks may be added.
            if (entry.Entity is PatientDocument && entry.State is EntityState.Modified or EntityState.Deleted
                && (entry.State == EntityState.Deleted
                    || entry.OriginalValues.GetValue<DocumentStatus>(nameof(PatientDocument.Status)) == DocumentStatus.Voided
                    || entry.Properties.Any(p => p.IsModified && !DocumentMarks.Contains(p.Metadata.Name))
                    || (entry.OriginalValues.GetValue<DocumentStatus>(nameof(PatientDocument.Status)) == DocumentStatus.Signed && ((PatientDocument)entry.Entity).Status != DocumentStatus.Voided)))
                throw new InvalidOperationException("An issued document is immutable; void it and issue a new one.");
            if (entry.Entity is PayRule && entry.State is EntityState.Modified or EntityState.Deleted)
                throw new InvalidOperationException("Pay terms are append-only.");
            if (entry.Entity is PayrollRun run && entry.State is EntityState.Modified or EntityState.Deleted)
            {
                var was = entry.OriginalValues.GetValue<PayrollStatus>(nameof(PayrollRun.Status));
                if (entry.State == EntityState.Deleted || was is PayrollStatus.Reversed or PayrollStatus.Discarded || (was == PayrollStatus.Posted && run.Status != PayrollStatus.Reversed))
                    throw new InvalidOperationException("A posted payroll is immutable; reverse it with a reason.");
            }
            if (entry.Entity is PayrollLine line && entry.State is EntityState.Added or EntityState.Modified or EntityState.Deleted
                && Set<PayrollRun>().IgnoreQueryFilters().AsNoTracking().Any(r => r.Id == line.RunId && r.Status != PayrollStatus.Draft))
                throw new InvalidOperationException("Lines of a posted or closed payroll are immutable.");
            GuardModules(entry);
        }
        try { return await base.SaveChangesAsync(ct); }
        catch (DbUpdateConcurrencyException) { throw new ConflictException("The record was modified by another user. Reload and retry."); }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException pg)
        {
            throw pg.SqlState switch
            {
                PostgresErrorCodes.ExclusionViolation when pg.ConstraintName == "ex_payroll_runs_period" => new ConflictException("Another payroll already covers part of this period.", "payroll.overlap"),
                PostgresErrorCodes.ExclusionViolation => new ConflictException("The time slot is already booked for this dentist, patient or chair."),
                PostgresErrorCodes.CheckViolation when pg.ConstraintName == "ck_patient_not_merged" => new ConflictException("This card was merged into another one.", "merge.card_merged"),
                PostgresErrorCodes.UniqueViolation => new ConflictException("A record with the same unique value already exists."),
                _ => ex,
            };
        }
        catch (Exception ex) when (FindPostgres(ex) is { SqlState: PostgresErrorCodes.DeadlockDetected or PostgresErrorCodes.SerializationFailure })
        {
            // Concurrent writers contended for the same exclusion-constraint range; the caller may simply retry.
            throw new ConflictException("The request conflicted with a concurrent change. Retry.");
        }
    }

    private static PostgresException? FindPostgres(Exception? ex)
    {
        for (; ex is not null; ex = ex.InnerException) if (ex is PostgresException pg) return pg;
        return null;
    }
}
