using Dentalis.Domain.Finance;
using Dentalis.Domain.Clinical;
using Dentalis.Domain.Documents;
using Dentalis.Domain.Inventory;
using Dentalis.Domain.Organizations;
using Dentalis.Domain.Patients;
using Dentalis.Domain.Scheduling;
using Dentalis.Domain.Security;
using Microsoft.EntityFrameworkCore;

namespace Dentalis.Application.Abstractions;

public interface ITenantContext
{
    Guid? OrganizationId { get; }
    Guid? UserId { get; }
    string? IpAddress { get; }
    Guid RequireOrganization() => OrganizationId ?? throw new ForbiddenException("No tenant in context.");
}

/// <summary>
/// Lets an anonymous request act inside one organization. Only the public booking service (organization resolved from
/// an enabled booking slug) and the public queue board service (organization resolved from the board found by the hash of its
/// secret link) may use it, always on the server; the organization never comes from client input directly.
/// </summary>
public interface IPublicTenantScope
{
    void Enter(Guid organizationId);
}

/// <summary>Persistence port. Tenant filtering is enforced by the implementation.</summary>
public partial interface IAppDbContext
{
    DbSet<Organization> Organizations { get; }
    DbSet<Clinic> Clinics { get; }
    DbSet<Patient> Patients { get; }
    DbSet<Appointment> Appointments { get; }
    DbSet<AuditEntry> AuditEntries { get; }
    DbSet<MedicalRecord> MedicalRecords { get; }
    DbSet<MedicalRecordVersion> MedicalRecordVersions { get; }
    DbSet<ToothEntry> ToothEntries { get; }
    DbSet<WaitlistEntry> Waitlist { get; }
    DbSet<Room> Rooms { get; }
    DbSet<Chair> Chairs { get; }
    DbSet<HealthItem> HealthItems { get; }
    DbSet<TreatmentPlan> TreatmentPlans { get; }
    DbSet<TreatmentPlanItem> TreatmentPlanItems { get; }
    DbSet<StockItem> StockItems { get; }
    DbSet<StockBatch> StockBatches { get; }
    DbSet<StockMovement> StockMovements { get; }
    DbSet<PatientFile> PatientFiles { get; }
    DbSet<Invoice> Invoices { get; }
    DbSet<InvoiceLine> InvoiceLines { get; }
    DbSet<Payment> Payments { get; }
    DbSet<CashShift> CashShifts { get; }
    DbSet<Equipment> Equipment { get; }
    DbSet<SterilizationCycle> SterilizationCycles { get; }
    DbSet<LabOrder> LabOrders { get; }
    DbSet<Expense> Expenses { get; }
    DbSet<OnlineBookingSettings> OnlineBookingSettings { get; }
    DbSet<BookingRequest> BookingRequests { get; }
    DbSet<DocumentTemplate> DocumentTemplates { get; }
    DbSet<PatientDocument> PatientDocuments { get; }
    DbSet<PayRule> PayRules { get; }
    DbSet<PayrollRun> PayrollRuns { get; }
    DbSet<PayrollLine> PayrollLines { get; }
    Task<int> SaveChangesAsync(CancellationToken ct = default);
    Task<Microsoft.EntityFrameworkCore.Storage.IDbContextTransaction> BeginTransactionAsync(CancellationToken ct = default);
}

public interface IUserDirectory
{
    Task<IReadOnlyList<UserRecord>> ListAsync(Guid organizationId, CancellationToken ct);
    Task<UserRecord?> FindAsync(Guid organizationId, Guid userId, CancellationToken ct);
    Task<UserRecord> CreateAsync(Guid organizationId, Guid? clinicId, string fullName, string email, string password, string role, CancellationToken ct);
    Task SetActiveAsync(Guid organizationId, Guid userId, bool active, CancellationToken ct);
    Task<bool> AnyOrganizationAsync(CancellationToken ct);
    /// <summary>Null when the user does not exist in this organization.</summary>
    Task<UserProfileRecord?> FindProfileAsync(Guid organizationId, Guid userId, CancellationToken ct);
    /// <summary>Changes the name and profile fields only; commits pending changes of the current unit of work with them.</summary>
    Task UpdateProfileAsync(Guid organizationId, Guid userId, string fullName, ProfileFields fields, CancellationToken ct);
}

public sealed record UserRecord(Guid Id, string Email, string FullName, IReadOnlyList<string> Roles, bool IsActive);

public sealed record ProfileFields(string? JobTitle, string? Specialization, string? Phone, string? Bio, string? Color, string? Language, DateOnly? WorkingSince);

public sealed record UserProfileRecord(UserRecord User, ProfileFields Fields, bool MfaEnabled, DateTimeOffset CreatedAt);

public interface IAuditWriter
{
    /// <summary>Adds an audit entry to the current unit of work; committed by the caller's SaveChanges.</summary>
    void Record(string action, string? entityType = null, string? entityId = null);
    /// <summary>Writes and commits an entry for an explicit tenant (login, setup).</summary>
    Task RecordAndSaveAsync(Guid organizationId, Guid? userId, string action, CancellationToken ct = default);
}

public sealed class SetupOptions
{
    /// <summary>When false, registration is only possible while no organization exists (first-launch wizard).</summary>
    public bool AllowMultipleOrganizations { get; set; }
}
