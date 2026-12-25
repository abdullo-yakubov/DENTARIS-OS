using Tabassum.Application.Abstractions;
using Tabassum.Application.Scheduling;
using Tabassum.Contracts;
using Tabassum.Domain.Inventory;
using Microsoft.EntityFrameworkCore;

namespace Tabassum.Application.Inventory;

/// <summary>Equipment register, sterilisation journal (append-only) and dental-lab orders.</summary>
public sealed class OperationsService(IAppDbContext db, ITenantContext tenant, IAuditWriter audit, TimeProvider clock)
{
    private Task<DateOnly> TodayAsync(CancellationToken ct) => db.TodayAsync(clock, ct);

    // ---- equipment
    public async Task<IReadOnlyList<EquipmentDto>> EquipmentAsync(CancellationToken ct)
    {
        var today = await TodayAsync(ct);
        var rows = await db.Equipment.AsNoTracking().Where(e => e.IsActive).OrderBy(e => e.Name).ToListAsync(ct);
        return rows.Select(e => Map(e, today)).ToList();
    }

    public async Task<EquipmentDto> AddEquipmentAsync(EquipmentInput r, CancellationToken ct)
    {
        new Validator().Check(Enum.TryParse<EquipmentKind>(r.Kind, true, out _), nameof(r.Kind), "Invalid value.").ThrowIfInvalid();
        var e = Run(() => Equipment.Create(r.Name, Enum.Parse<EquipmentKind>(r.Kind, true), r.SerialNumber, r.NextServiceOn), nameof(r.Name));
        db.Equipment.Add(e);
        audit.Record("equipment.added", nameof(Equipment), e.Id.ToString());
        await db.SaveChangesAsync(ct);
        return Map(e, await TodayAsync(ct));
    }

    public async Task<EquipmentDto> ServiceAsync(Guid id, ServiceRequest r, CancellationToken ct)
    {
        var e = await db.Equipment.SingleOrDefaultAsync(x => x.Id == id, ct) ?? throw new NotFoundException();
        var today = await TodayAsync(ct);
        if (r.DoneOn > today) throw Invalid(nameof(r.DoneOn), "Service date cannot be in the future.");
        Conflicting(() => e.RecordService(r.DoneOn, r.NextServiceOn), nameof(r.NextServiceOn));
        audit.Record("equipment.serviced", nameof(Equipment), id.ToString());
        await db.SaveChangesAsync(ct);
        return Map(e, today);
    }

    public async Task ArchiveEquipmentAsync(Guid id, CancellationToken ct)
    {
        var e = await db.Equipment.SingleOrDefaultAsync(x => x.Id == id, ct) ?? throw new NotFoundException();
        e.Archive();
        audit.Record("equipment.archived", nameof(Equipment), id.ToString());
        await db.SaveChangesAsync(ct);
    }

    // ---- sterilisation
    public async Task<IReadOnlyList<SterilizationDto>> CyclesAsync(CancellationToken ct)
    {
        var rows = await (from c in db.SterilizationCycles.AsNoTracking()
                          join e in db.Equipment.AsNoTracking() on c.EquipmentId equals e.Id
                          orderby c.RunAt descending
                          select new { c, e.Name }).Take(200).ToListAsync(ct);
        return rows.Select(x => new SterilizationDto(x.c.Id, x.c.EquipmentId, x.Name, x.c.BatchCode, x.c.Program, x.c.RunAt, x.c.OperatorId, x.c.Passed, x.c.Note)).ToList();
    }

    public async Task<SterilizationDto> AddCycleAsync(SterilizationInput r, CancellationToken ct)
    {
        var user = tenant.UserId ?? throw new ForbiddenException("No user in context.");
        var eq = await db.Equipment.AsNoTracking().SingleOrDefaultAsync(x => x.Id == r.EquipmentId && x.IsActive, ct)
            ?? throw Invalid(nameof(r.EquipmentId), "Equipment not found.");
        if (eq.Kind != EquipmentKind.Autoclave) throw Invalid(nameof(r.EquipmentId), "Only an autoclave can run a sterilisation cycle.");
        if (await db.SterilizationCycles.AnyAsync(c => c.BatchCode == r.BatchCode.Trim(), ct)) throw new ConflictException("This batch code is already registered.");
        var c = Run(() => SterilizationCycle.Create(eq.Id, r.BatchCode, r.Program, clock.GetUtcNow(), user, r.Passed, r.Note), nameof(r.BatchCode));
        db.SterilizationCycles.Add(c);
        audit.Record(r.Passed ? "sterilization.passed" : "sterilization.failed", nameof(SterilizationCycle), c.Id.ToString());
        await db.SaveChangesAsync(ct);
        return new SterilizationDto(c.Id, eq.Id, eq.Name, c.BatchCode, c.Program, c.RunAt, c.OperatorId, c.Passed, c.Note);
    }

    // ---- lab orders
    public async Task<IReadOnlyList<LabOrderDto>> LabOrdersAsync(bool openOnly, CancellationToken ct)
    {
        var today = await TodayAsync(ct);
        var q = db.LabOrders.AsNoTracking().AsQueryable();
        if (openOnly) q = q.Where(o => o.Status == LabOrderStatus.Sent);
        var rows = await (from o in q
                          join p in db.Patients.AsNoTracking() on o.PatientId equals p.Id
                          orderby o.DueOn
                          select new { o, p.LastName, p.FirstName }).Take(300).ToListAsync(ct);
        return rows.Select(x => Map(x.o, $"{x.LastName} {x.FirstName}", today)).ToList();
    }

    public async Task<LabOrderDto> AddLabOrderAsync(LabOrderInput r, CancellationToken ct)
    {
        var p = await db.Patients.AsNoTracking().SingleOrDefaultAsync(x => x.Id == r.PatientId && !x.IsArchived, ct)
            ?? throw Invalid(nameof(r.PatientId), "Patient not found.");
        new Validator().Check(r.Tooth is null or (>= 11 and <= 85), nameof(r.Tooth), "Invalid FDI tooth number.").ThrowIfInvalid();
        var today = await TodayAsync(ct);
        var o = Run(() => LabOrder.Create(p.Id, r.LabName, r.WorkType, r.Tooth, r.SentOn ?? today, r.DueOn, r.Cost), nameof(r.DueOn));
        db.LabOrders.Add(o);
        audit.Record("lab.order.sent", nameof(LabOrder), o.Id.ToString());
        await db.SaveChangesAsync(ct);
        return Map(o, $"{p.LastName} {p.FirstName}", today);
    }

    public Task<LabOrderDto> ReceiveAsync(Guid id, ReceiveLabRequest r, CancellationToken ct) =>
        CloseAsync(id, "lab.order.received", (o, today) => o.Receive(r.ReceivedOn ?? today), ct);

    public Task<LabOrderDto> CancelLabAsync(Guid id, string reason, CancellationToken ct)
    {
        new Validator().Required(reason, nameof(reason), 500).ThrowIfInvalid();
        return CloseAsync(id, "lab.order.cancelled", (o, _) => o.Cancel(reason), ct);
    }

    private async Task<LabOrderDto> CloseAsync(Guid id, string action, Action<LabOrder, DateOnly> change, CancellationToken ct)
    {
        var o = await db.LabOrders.SingleOrDefaultAsync(x => x.Id == id, ct) ?? throw new NotFoundException();
        var today = await TodayAsync(ct);
        Conflicting(() => change(o, today), "reason");
        audit.Record(action, nameof(LabOrder), id.ToString());
        await db.SaveChangesAsync(ct);
        var p = await db.Patients.AsNoTracking().SingleAsync(x => x.Id == o.PatientId, ct);
        return Map(o, $"{p.LastName} {p.FirstName}", today);
    }

    private static EquipmentDto Map(Equipment e, DateOnly today) =>
        new(e.Id, e.Name, e.Kind.ToString(), e.SerialNumber, e.LastServiceOn, e.NextServiceOn, e.IsActive, e.NextServiceOn is { } n && n <= today);

    private static LabOrderDto Map(LabOrder o, string patient, DateOnly today) =>
        new(o.Id, o.PatientId, patient, o.LabName, o.WorkType, o.Tooth, o.SentOn, o.DueOn, o.Cost, o.Status.ToString(), o.ReceivedOn, o.CancelReason,
            o.Status == LabOrderStatus.Sent && o.DueOn < today);

    private static ValidationFailedException Invalid(string field, string msg) => new(new Dictionary<string, string[]> { [field] = [msg] });

    private static T Run<T>(Func<T> f, string field)
    {
        try { return f(); } catch (ArgumentException e) { throw Invalid(field, e.Message); }
    }

    private static void Conflicting(Action a, string field)
    {
        try { a(); }
        catch (InvalidOperationException e) { throw new ConflictException(e.Message); }
        catch (ArgumentException e) { throw Invalid(field, e.Message); }
    }
}
