using Tabassum.Application.Abstractions;
using Tabassum.Contracts;
using Tabassum.Domain.Scheduling;
using Microsoft.EntityFrameworkCore;

namespace Tabassum.Application.Scheduling;

/// <summary>Waitlist and the "who to remind" list. Reminders are a worklist for staff; the system sends nothing by itself.</summary>
public sealed class WaitlistService(IAppDbContext db, IUserDirectory users, ITenantContext tenant, IAuditWriter audit, AppointmentService appointments, TimeProvider clock)
{
    public async Task<IReadOnlyList<WaitlistDto>> ListAsync(string? status, CancellationToken ct)
    {
        var want = WaitlistStatus.Waiting;
        if (!string.IsNullOrEmpty(status) && !Enum.TryParse(status, true, out want))
            throw new ValidationFailedException(new Dictionary<string, string[]> { ["status"] = ["Invalid status."] });
        var rows = await (from w in db.Waitlist.AsNoTracking()
                          join p in db.Patients.AsNoTracking() on w.PatientId equals p.Id
                          where w.Status == want
                          orderby w.CreatedAt
                          select new { w, p.LastName, p.FirstName, p.Phone }).Take(500).ToListAsync(ct);
        var names = await DentistNamesAsync(ct);
        return rows.Select(r => Map(r.w, $"{r.LastName} {r.FirstName}", r.Phone, names)).ToList();
    }

    public async Task<WaitlistDto> AddAsync(WaitlistInput r, CancellationToken ct)
    {
        new Validator().Optional(r.Note, nameof(r.Note), 500)
            .Check(r.PreferredFrom is null || r.PreferredTo is null || r.PreferredTo >= r.PreferredFrom, nameof(r.PreferredTo), "Must not be before start.")
            .ThrowIfInvalid();
        var p = await db.Patients.AsNoTracking().SingleOrDefaultAsync(x => x.Id == r.PatientId && !x.IsArchived, ct)
            ?? throw new ValidationFailedException(new Dictionary<string, string[]> { [nameof(r.PatientId)] = ["Patient not found."] });
        var names = await DentistNamesAsync(ct);
        if (r.DentistId is { } d && !names.ContainsKey(d))
            throw new ValidationFailedException(new Dictionary<string, string[]> { [nameof(r.DentistId)] = ["Dentist not found."] });
        if (await db.Waitlist.AnyAsync(w => w.PatientId == p.Id && w.Status == WaitlistStatus.Waiting, ct))
            throw new ConflictException("Patient is already on the waitlist.");
        var w = WaitlistEntry.Create(p.Id, r.DentistId, r.PreferredFrom, r.PreferredTo, r.Note);
        db.Waitlist.Add(w);
        audit.Record("waitlist.added", nameof(WaitlistEntry), w.Id.ToString());
        await db.SaveChangesAsync(ct);
        return Map(w, $"{p.LastName} {p.FirstName}", p.Phone, names);
    }

    public async Task RemoveAsync(Guid id, string reason, CancellationToken ct)
    {
        new Validator().Required(reason, nameof(reason), 500).ThrowIfInvalid();
        var w = await db.Waitlist.SingleOrDefaultAsync(x => x.Id == id, ct) ?? throw new NotFoundException();
        try { w.Remove(reason); } catch (InvalidOperationException e) { throw new ConflictException(e.Message); }
        audit.Record("waitlist.removed", nameof(WaitlistEntry), id.ToString());
        await db.SaveChangesAsync(ct);
    }

    public async Task<AppointmentDto> BookAsync(Guid id, WaitlistBookRequest r, CancellationToken ct)
    {
        var w = await db.Waitlist.SingleOrDefaultAsync(x => x.Id == id, ct) ?? throw new NotFoundException();
        if (w.Status != WaitlistStatus.Waiting) throw new ConflictException("Entry is no longer waiting.");
        var appt = await appointments.CreateAsync(new CreateAppointmentRequest(w.PatientId, r.DentistId, r.StartsAt, r.DurationMinutes, w.Note, r.ChairId), ct);
        w.MarkBooked(appt.Id);
        audit.Record("waitlist.booked", nameof(WaitlistEntry), id.ToString());
        await db.SaveChangesAsync(ct);
        return appt;
    }

    /// <summary>Upcoming appointments that still need a reminder call/message (Scheduled or Confirmed) within the next <paramref name="hours"/> hours.</summary>
    public async Task<IReadOnlyList<ReminderDto>> RemindersAsync(int hours, CancellationToken ct)
    {
        new Validator().Check(hours is >= 1 and <= 168, nameof(hours), "Between 1 and 168.").ThrowIfInvalid();
        var now = clock.GetUtcNow(); var end = now.AddHours(hours);
        var rows = await (from a in db.Appointments.AsNoTracking()
                          join p in db.Patients.AsNoTracking() on a.PatientId equals p.Id
                          where a.StartsAt > now && a.StartsAt <= end && (a.Status == AppointmentStatus.Scheduled || a.Status == AppointmentStatus.Confirmed)
                          orderby a.StartsAt
                          select new { a, p.LastName, p.FirstName, p.Phone }).Take(500).ToListAsync(ct);
        var names = await DentistNamesAsync(ct);
        return rows.Select(r => new ReminderDto(r.a.Id, r.a.PatientId, $"{r.LastName} {r.FirstName}", r.Phone,
            names.GetValueOrDefault(r.a.DentistId, "—"), r.a.StartsAt, r.a.Status.ToString())).ToList();
    }

    private async Task<Dictionary<Guid, string>> DentistNamesAsync(CancellationToken ct) =>
        (await users.ListAsync(tenant.RequireOrganization(), ct)).ToDictionary(u => u.Id, u => u.FullName);

    private static WaitlistDto Map(WaitlistEntry w, string patient, string? phone, Dictionary<Guid, string> names) =>
        new(w.Id, w.PatientId, patient, phone, w.DentistId, w.DentistId is { } d ? names.GetValueOrDefault(d, "—") : null,
            w.PreferredFrom, w.PreferredTo, w.Note, w.Status.ToString(), w.AppointmentId, w.CreatedAt);
}
