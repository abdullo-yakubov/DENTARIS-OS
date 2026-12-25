using Tabassum.Application.Abstractions;
using Tabassum.Application.Scheduling;
using Tabassum.Contracts;
using Tabassum.Domain.Clinical.Specialty;
using Tabassum.Domain.Patients;
using Microsoft.EntityFrameworkCore;

namespace Tabassum.Application.Clinical;

/// <summary>
/// Periodontal, endodontic, implant and orthodontic charts. Route permissions (clinical.read / clinical.write) are enforced
/// at the API edge; tenant isolation by the query filters.
/// </summary>
public sealed partial class SpecialtyService(IAppDbContext db, ITenantContext tenant, IUserDirectory users, IAuditWriter audit, TimeProvider clock)
{
    private Guid RequireUser() => tenant.UserId ?? throw new ForbiddenException("No user in context.");

    private async Task EnsurePatientAsync(Guid patientId, CancellationToken ct)
    {
        if (!await db.Patients.AnyAsync(p => p.Id == patientId, ct)) throw new NotFoundException();
    }

    private async Task EnsureWritableAsync(Guid patientId, CancellationToken ct)
    {
        var patient = await db.Patients.AsNoTracking().Where(p => p.Id == patientId)
            .Select(p => new { p.IsArchived }).SingleOrDefaultAsync(ct) ?? throw new NotFoundException();
        if (patient.IsArchived) throw new ConflictException("The patient is archived.", "specialty.patientArchived");
    }

    private async Task AuditViewAsync(string chart, Guid patientId, CancellationToken ct)
    {
        audit.Record($"clinical.{chart}.viewed", nameof(Patient), patientId.ToString());
        await db.SaveChangesAsync(ct);
    }

    private async Task<Dictionary<Guid, string>> NamesAsync(CancellationToken ct) =>
        (await users.ListAsync(tenant.RequireOrganization(), ct)).ToDictionary(u => u.Id, u => u.FullName);

    private async Task<DateOnly> TodayAsync(CancellationToken ct)
    {
        var zoneId = await db.Organizations.AsNoTracking().Select(o => o.TimeZoneId).SingleOrDefaultAsync(ct)
            ?? throw new NotFoundException();
        return ClinicTime.LocalDate(clock.GetUtcNow(), TimeZoneInfo.FindSystemTimeZoneById(zoneId));
    }

    private async Task EnsureNotFutureAsync(DateOnly date, string field, CancellationToken ct)
    {
        if (date < new DateOnly(1900, 1, 1) || date > await TodayAsync(ct))
            throw new ValidationFailedException(new Dictionary<string, string[]> { [field] = ["The date cannot be in the future."] });
    }

    private static async Task<T> FindAsync<T>(DbSet<T> set, Guid patientId, Guid id, CancellationToken ct) where T : ChartRecord =>
        await set.SingleOrDefaultAsync(r => r.Id == id && r.PatientId == patientId, ct) ?? throw new NotFoundException();

    private static uint RowVersion<T>(DbSet<T> set, T record) where T : ChartRecord =>
        set.Entry(record).Property<uint>("xmin").CurrentValue;

    private static void EnsureVersion<T>(DbSet<T> set, T record, uint expected) where T : ChartRecord
    {
        if (RowVersion(set, record) != expected)
            throw new ConflictException("The record was modified by another user. Reload and retry.", "specialty.stale");
    }

    private async Task<T> LockAsync<T>(DbSet<T> set, string chart, Guid patientId, Guid id, uint version, CancellationToken ct)
        where T : ChartRecord
    {
        await EnsureWritableAsync(patientId, ct);
        var record = await FindAsync(set, patientId, id, ct);
        EnsureVersion(set, record, version);
        Domain(() => record.Lock(RequireUser(), clock.GetUtcNow()));
        audit.Record($"clinical.{chart}.finalized", nameof(Patient), patientId.ToString());
        await db.SaveChangesAsync(ct);
        return record;
    }

    private async Task<T> StartCorrectionAsync<T>(
        DbSet<T> set, string chart, Guid patientId, Guid id, Func<T, T> correct, CancellationToken ct) where T : ChartRecord
    {
        await EnsureWritableAsync(patientId, ct);
        var record = await FindAsync(set, patientId, id, ct);
        if (await set.AnyAsync(r => r.SeriesId == record.SeriesId && r.Revision > record.Revision, ct))
            throw new ConflictException("A newer version of this record already exists.", "specialty.notLatest");
        var next = Domain(() => correct(record));
        set.Add(next);
        audit.Record($"clinical.{chart}.correction_started", nameof(Patient), patientId.ToString());
        await db.SaveChangesAsync(ct);
        return next;
    }

    private SpecialtyMetaDto Meta<T>(DbSet<T> set, T r, IReadOnlyDictionary<Guid, string> names) where T : ChartRecord => new(
        r.Id, r.SeriesId, r.Revision, r.PreviousVersionId, r.State.ToString(), names.GetValueOrDefault(r.AuthorId), r.CreatedAt,
        r.CorrectionReason, r.FinalizedById is { } f ? names.GetValueOrDefault(f) : null, r.FinalizedAt, RowVersion(set, r));

    private static void Domain(Action action) => Domain<bool>(() => { action(); return true; });

    private static T Domain<T>(Func<T> action)
    {
        try { return action(); }
        catch (InvalidOperationException ex) { throw new ConflictException(ex.Message, "specialty.notAllowed"); }
        catch (ArgumentException ex)
        {
            var field = ex.ParamName ?? "value";
            var message = ex.Message.Split(" (Parameter", 2)[0];
            throw new ValidationFailedException(new Dictionary<string, string[]> { [field] = [message] });
        }
    }
}
