using Tabassum.Application.Abstractions;
using Tabassum.Application.Scheduling;
using Tabassum.Contracts;
using Tabassum.Domain.Inventory;
using Tabassum.Domain.Scheduling;
using Tabassum.Domain.Tasks;
using Microsoft.EntityFrameworkCore;

namespace Tabassum.Application.Inventory;

/// <summary>Sterilisation traceability: which cycle was used at which visit, and recall of a cycle found to be bad.</summary>
public sealed class SterilizationLinkService(IAppDbContext db, ITenantContext tenant, IUserDirectory users, IAuditWriter audit)
{
    public async Task<IReadOnlyList<SterilizationCycleStatusDto>> CyclesAsync(Guid? forAppointment, CancellationToken ct)
    {
        var zone = await db.ZoneAsync(ct);
        var query = from c in db.SterilizationCycles.AsNoTracking()
                    join e in db.Equipment.AsNoTracking() on c.EquipmentId equals e.Id
                    select new { Cycle = c, Equipment = e.Name };
        DateOnly? visitDay = null;
        if (forAppointment is { } id)
        {
            var visit = await VisitAsync(id, ct);
            visitDay = ClinicTime.LocalDate(visit.StartsAt, zone);
            var from = visit.StartsAt.AddDays(-SterileShelfLife.Days - 1);
            var to = visit.EndsAt;
            query = query.Where(x => x.Cycle.Passed && x.Cycle.RunAt >= from && x.Cycle.RunAt <= to
                && !db.SterilizationRecalls.Any(r => r.CycleId == x.Cycle.Id));
        }
        var rows = await query.OrderByDescending(x => x.Cycle.RunAt).Take(200).ToListAsync(ct);
        var ids = rows.Select(x => x.Cycle.Id).ToList();
        var recalls = await db.SterilizationRecalls.AsNoTracking().Where(r => ids.Contains(r.CycleId)).ToDictionaryAsync(r => r.CycleId, ct);
        var visits = await ActiveUses().Where(u => ids.Contains(u.CycleId)).GroupBy(u => u.CycleId)
            .Select(g => new { CycleId = g.Key, Count = g.Count() }).ToDictionaryAsync(x => x.CycleId, x => x.Count, ct);
        return rows.Select(x =>
        {
            var c = x.Cycle;
            var recall = recalls.GetValueOrDefault(c.Id);
            return new SterilizationCycleStatusDto(c.Id, c.EquipmentId, x.Equipment, c.BatchCode, c.PackLabel, c.Program, c.RunAt,
                c.Passed, c.Note, recall?.Reason, recall?.CreatedAt, ExpiresOn(c, zone), visits.GetValueOrDefault(c.Id));
        }).Where(c => visitDay is not { } day || c.ExpiresOn >= day).ToList();
    }

    public async Task<IReadOnlyList<SterilizationUseDto>> ForVisitAsync(Guid appointmentId, CancellationToken ct)
    {
        await VisitAsync(appointmentId, ct);
        var rows = await db.SterilizationUses.AsNoTracking().Where(u => u.AppointmentId == appointmentId).OrderBy(u => u.CreatedAt).ToListAsync(ct);
        var cycleIds = rows.Select(u => u.CycleId).Distinct().ToList();
        var cycles = await (from c in db.SterilizationCycles.AsNoTracking()
                            join e in db.Equipment.AsNoTracking() on c.EquipmentId equals e.Id
                            where cycleIds.Contains(c.Id)
                            select new { Cycle = c, Equipment = e.Name }).ToDictionaryAsync(x => x.Cycle.Id, ct);
        var recalled = (await db.SterilizationRecalls.AsNoTracking().Where(r => cycleIds.Contains(r.CycleId)).Select(r => r.CycleId).ToListAsync(ct)).ToHashSet();
        var names = (await users.ListAsync(tenant.RequireOrganization(), ct)).ToDictionary(u => u.Id, u => u.FullName);
        var reversals = rows.Where(u => u.ReversesId != null).ToDictionary(u => u.ReversesId!.Value);
        return rows.Where(u => u.ReversesId == null).Select(u =>
        {
            var x = cycles[u.CycleId];
            var reversal = reversals.GetValueOrDefault(u.Id);
            return new SterilizationUseDto(u.Id, u.CycleId, x.Cycle.BatchCode, x.Cycle.PackLabel, x.Cycle.RunAt, x.Equipment,
                !x.Cycle.Passed || recalled.Contains(u.CycleId), u.CreatedAt, names.GetValueOrDefault(u.RecordedById),
                reversal is not null, reversal?.Reason,
                reversal is null ? null : names.GetValueOrDefault(reversal.RecordedById), reversal?.CreatedAt);
        }).ToList();
    }

    public async Task<IReadOnlyList<SterilizationUseDto>> LinkAsync(Guid appointmentId, SterilizationLinkRequest r, CancellationToken ct)
    {
        var user = UserId();
        await using var tx = await db.BeginTransactionAsync(ct);
        await LockAsync(ct);
        var visit = await VisitAsync(appointmentId, ct);
        if (visit.Status is AppointmentStatus.Cancelled or AppointmentStatus.NoShow)
            throw new ConflictException("The visit did not take place.", "sterilization.visit_inactive");
        var cycle = await CycleAsync(r.CycleId, ct);
        if (!cycle.Passed || await db.SterilizationRecalls.AnyAsync(x => x.CycleId == cycle.Id, ct))
            throw new ConflictException("This cycle failed. Its packs must not be used.", "sterilization.cycle_failed");
        if (cycle.RunAt > visit.EndsAt)
            throw new ConflictException("The cycle was run after the visit.", "sterilization.cycle_after_visit");
        var zone = await db.ZoneAsync(ct);
        var day = ClinicTime.LocalDate(visit.StartsAt, zone);
        if (day > ExpiresOn(cycle, zone))
            throw new ConflictException("The sterile shelf life of this cycle has passed.", "sterilization.cycle_expired");
        if (await ActiveUses().AnyAsync(u => u.CycleId == cycle.Id && u.AppointmentId == appointmentId, ct))
            throw new ConflictException("This cycle is already linked to the visit.", "sterilization.already_linked");

        var use = SterilizationUse.Link(cycle.Id, appointmentId, user);
        db.SterilizationUses.Add(use);
        audit.Record("sterilization.linked", nameof(SterilizationUse), use.Id.ToString());
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return await ForVisitAsync(appointmentId, ct);
    }

    public async Task<IReadOnlyList<SterilizationUseDto>> CancelAsync(Guid useId, SterilizationReasonRequest r, CancellationToken ct)
    {
        var user = UserId();
        new Validator().Required(r.Reason, nameof(r.Reason), 500).ThrowIfInvalid();
        await using var tx = await db.BeginTransactionAsync(ct);
        await LockAsync(ct);
        var use = await db.SterilizationUses.AsNoTracking().SingleOrDefaultAsync(u => u.Id == useId && u.ReversesId == null, ct)
            ?? throw new NotFoundException();
        if (await db.SterilizationUses.AnyAsync(u => u.ReversesId == useId, ct))
            throw new ConflictException("This entry is already cancelled.", "sterilization.already_cancelled");
        var reversal = use.Reverse(r.Reason, user);
        db.SterilizationUses.Add(reversal);
        audit.Record("sterilization.unlinked", nameof(SterilizationUse), reversal.Id.ToString());
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return await ForVisitAsync(use.AppointmentId, ct);
    }

    public async Task RecallAsync(Guid cycleId, SterilizationReasonRequest r, CancellationToken ct)
    {
        var user = UserId();
        new Validator().Required(r.Reason, nameof(r.Reason), 500).ThrowIfInvalid();
        await using var tx = await db.BeginTransactionAsync(ct);
        await LockAsync(ct);
        var cycle = await CycleAsync(cycleId, ct);
        if (!cycle.Passed) throw new ConflictException("The cycle is already recorded as failed.", "sterilization.already_failed");
        if (await db.SterilizationRecalls.AnyAsync(x => x.CycleId == cycleId, ct))
            throw new ConflictException("The cycle is already recalled.", "sterilization.already_failed");
        db.SterilizationRecalls.Add(SterilizationRecall.Create(cycleId, r.Reason, user));
        audit.Record("sterilization.recalled", nameof(SterilizationCycle), cycleId.ToString());
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
    }

    /// <summary>Which visits used a cycle. Patient identity is returned only when <paramref name="showPatients"/> is true.</summary>
    public async Task<SterilizationExposureReportDto> ExposureAsync(Guid cycleId, bool showPatients, CancellationToken ct)
    {
        var cycle = await CycleAsync(cycleId, ct);
        var failed = !cycle.Passed || await db.SterilizationRecalls.AnyAsync(x => x.CycleId == cycleId, ct);
        var rows = await (from u in ActiveUses()
                          join a in db.Appointments.AsNoTracking() on u.AppointmentId equals a.Id
                          join p in db.Patients.AsNoTracking() on a.PatientId equals p.Id
                          where u.CycleId == cycleId
                          orderby a.StartsAt
                          select new { u.Id, u.AppointmentId, a.StartsAt, PatientId = p.Id, p.LastName, p.FirstName, p.Number, p.Phone }).ToListAsync(ct);
        var visits = rows.Select(x => showPatients
            ? new SterilizationExposureDto(x.Id, x.AppointmentId, x.StartsAt, x.PatientId, $"{x.LastName} {x.FirstName}", x.Number, x.Phone)
            : new SterilizationExposureDto(x.Id, x.AppointmentId, x.StartsAt, null, null, null, null)).ToList();
        if (showPatients)
        {
            audit.Record("sterilization.exposure.viewed", nameof(SterilizationCycle), cycleId.ToString());
            await db.SaveChangesAsync(ct);
        }
        return new SterilizationExposureReportDto(cycle.Id, cycle.BatchCode, failed, !showPatients, visits);
    }

    /// <summary>Recalled cycles whose packs are recorded as used at a visit.</summary>
    public async Task<IReadOnlyList<SterilizationAlertDto>> AlertsAsync(CancellationToken ct)
    {
        var rows = await (from r in db.SterilizationRecalls.AsNoTracking()
                          join c in db.SterilizationCycles.AsNoTracking() on r.CycleId equals c.Id
                          orderby r.CreatedAt descending
                          select new { Recall = r, Cycle = c }).Take(100).ToListAsync(ct);
        var ids = rows.Select(x => x.Cycle.Id).ToList();
        var visits = await ActiveUses().Where(u => ids.Contains(u.CycleId)).GroupBy(u => u.CycleId)
            .Select(g => new { CycleId = g.Key, Count = g.Count() }).ToDictionaryAsync(x => x.CycleId, x => x.Count, ct);
        return rows.Where(x => visits.ContainsKey(x.Cycle.Id))
            .Select(x => new SterilizationAlertDto(x.Cycle.Id, x.Cycle.BatchCode, x.Cycle.PackLabel, x.Recall.Reason, x.Recall.CreatedAt, visits[x.Cycle.Id]))
            .ToList();
    }

    // ---------- helpers ----------

    private IQueryable<SterilizationUse> ActiveUses() =>
        db.SterilizationUses.AsNoTracking().Where(u => u.ReversesId == null && !db.SterilizationUses.Any(x => x.ReversesId == u.Id));

    private static DateOnly ExpiresOn(SterilizationCycle c, TimeZoneInfo zone) => ClinicTime.LocalDate(c.RunAt, zone).AddDays(SterileShelfLife.Days);

    private Task LockAsync(CancellationToken ct) => db.LockAsync($"sterilization:{tenant.RequireOrganization():N}", ct);

    private Guid UserId() => tenant.UserId ?? throw new ForbiddenException("No user in context.");

    private async Task<Appointment> VisitAsync(Guid id, CancellationToken ct) =>
        await db.Appointments.AsNoTracking().SingleOrDefaultAsync(a => a.Id == id, ct) ?? throw new NotFoundException();

    private async Task<SterilizationCycle> CycleAsync(Guid id, CancellationToken ct) =>
        await db.SterilizationCycles.AsNoTracking().SingleOrDefaultAsync(c => c.Id == id, ct) ?? throw new NotFoundException();
}
