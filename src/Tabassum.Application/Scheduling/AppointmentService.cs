using Tabassum.Application.Abstractions;
using Tabassum.Application.Scheduling;
using Tabassum.Contracts;
using Tabassum.Domain.Scheduling;
using Tabassum.Domain.Security;
using Microsoft.EntityFrameworkCore;

namespace Tabassum.Application.Scheduling;

public sealed class AppointmentService(IAppDbContext db, IUserDirectory users, ITenantContext tenant, IAuditWriter audit, TimeProvider clock, QueueService queue)
{
    public const int MaxRangeDays = 62;

    public async Task<IReadOnlyList<AppointmentDto>> ListAsync(DateTimeOffset rangeStart, DateTimeOffset rangeEnd, Guid? dentistId, CancellationToken ct)
    {
        new Validator()
            .Check(rangeEnd > rangeStart, "to", "Must be after 'from'.")
            .Check(rangeEnd - rangeStart <= TimeSpan.FromDays(MaxRangeDays), "to", $"Range is limited to {MaxRangeDays} days.")
            .ThrowIfInvalid();
        var rows = await (from a in db.Appointments.AsNoTracking()
                          join p in db.Patients.AsNoTracking() on a.PatientId equals p.Id
                          where a.StartsAt < rangeEnd && a.EndsAt > rangeStart && (dentistId == null || a.DentistId == dentistId)
                          orderby a.StartsAt
                          select new { a, p.LastName, p.FirstName }).ToListAsync(ct);
        var names = (await users.ListAsync(tenant.RequireOrganization(), ct)).ToDictionary(u => u.Id, u => u.FullName);
        return rows.Select(r => Map(r.a, $"{r.LastName} {r.FirstName}", names.GetValueOrDefault(r.a.DentistId, "—"))).ToList();
    }

    public async Task<AppointmentDto> CreateAsync(CreateAppointmentRequest r, CancellationToken ct)
    {
        ValidateTime(r.StartsAt, r.DurationMinutes).Optional(r.Reason, nameof(r.Reason), 500).ThrowIfInvalid();
        var org = tenant.RequireOrganization();
        var patient = await db.Patients.AsNoTracking().SingleOrDefaultAsync(p => p.Id == r.PatientId && !p.IsArchived, ct)
            ?? throw new ValidationFailedException(new Dictionary<string, string[]> { [nameof(r.PatientId)] = ["Patient not found."] });
        var dentist = await RequireDentistAndChairAsync(org, r.DentistId, r.ChairId, ct);

        var a = new Appointment { ClinicId = patient.ClinicId, ChairId = r.ChairId, PatientId = patient.Id, DentistId = dentist.Id, Reason = r.Reason?.Trim() };
        a.SetTime(r.StartsAt, r.StartsAt.AddMinutes(r.DurationMinutes));
        db.Appointments.Add(a);
        audit.Record("appointment.created", nameof(Appointment), a.Id.ToString());
        await db.SaveChangesAsync(ct); // overlap is rejected atomically by a PostgreSQL exclusion constraint -> ConflictException
        return Map(a, $"{patient.LastName} {patient.FirstName}", dentist.FullName);
    }

    public async Task<AppointmentDto> RescheduleAsync(Guid id, RescheduleAppointmentRequest r, CancellationToken ct)
    {
        ValidateTime(r.StartsAt, r.DurationMinutes).ThrowIfInvalid();
        var org = tenant.RequireOrganization();
        var a = await db.Appointments.SingleOrDefaultAsync(x => x.Id == id, ct) ?? throw new NotFoundException();
        var dentist = await RequireDentistAndChairAsync(org, r.DentistId, r.ChairId, ct);
        try { a.Reschedule(r.StartsAt, r.StartsAt.AddMinutes(r.DurationMinutes), dentist.Id, r.ChairId); }
        catch (InvalidOperationException e) { throw new ConflictException(e.Message); }
        var patient = await db.Patients.AsNoTracking().SingleAsync(p => p.Id == a.PatientId, ct);
        audit.Record("appointment.rescheduled", nameof(Appointment), id.ToString());
        await db.SaveChangesAsync(ct); // overlap -> ConflictException, as in CreateAsync
        return Map(a, $"{patient.LastName} {patient.FirstName}", dentist.FullName);
    }

    public async Task CancelAsync(Guid id, string reason, CancellationToken ct)
    {
        new Validator().Required(reason, nameof(reason), 500).ThrowIfInvalid();
        var a = await db.Appointments.SingleOrDefaultAsync(x => x.Id == id, ct) ?? throw new NotFoundException();
        try { a.Cancel(reason.Trim()); } catch (InvalidOperationException e) { throw new ConflictException(e.Message); }
        audit.Record("appointment.cancelled", nameof(Appointment), id.ToString());
        await db.SaveChangesAsync(ct);
    }

    public async Task ChangeStatusAsync(Guid id, string status, CancellationToken ct)
    {
        if (!Enum.TryParse<AppointmentStatus>(status, true, out var next))
            throw new ValidationFailedException(new Dictionary<string, string[]> { ["status"] = ["Invalid status."] });
        var a = await db.Appointments.SingleOrDefaultAsync(x => x.Id == id, ct) ?? throw new NotFoundException();
        try { a.ChangeStatus(next, clock.GetUtcNow()); } catch (InvalidOperationException e) { throw new ConflictException(e.Message); }
        audit.Record($"appointment.status:{next}", nameof(Appointment), id.ToString());
        await db.SaveChangesAsync(ct);
        // The waiting-room screen must show the ticket even when nobody has the queue page open.
        if (next == AppointmentStatus.Arrived) await queue.EnsureTicketsAsync(ct);
    }

    private Validator ValidateTime(DateTimeOffset startsAt, int durationMinutes) =>
        new Validator()
            .Check(durationMinutes is >= 5 and <= 480, nameof(CreateAppointmentRequest.DurationMinutes), "Between 5 and 480.")
            .Check(startsAt > clock.GetUtcNow().AddYears(-1) && startsAt < clock.GetUtcNow().AddYears(3), nameof(CreateAppointmentRequest.StartsAt), "Out of allowed range.");

    private async Task<UserRecord> RequireDentistAndChairAsync(Guid organizationId, Guid dentistId, Guid? chairId, CancellationToken ct)
    {
        var dentist = await users.FindAsync(organizationId, dentistId, ct);
        if (dentist is null || !DentistRule.IsBookable(dentist))
            throw new ValidationFailedException(new Dictionary<string, string[]> { [nameof(CreateAppointmentRequest.DentistId)] = ["Dentist not found."] });
        if (chairId is { } id && !await db.Chairs.AnyAsync(c => c.Id == id && c.IsActive, ct))
            throw new ValidationFailedException(new Dictionary<string, string[]> { [nameof(CreateAppointmentRequest.ChairId)] = ["Chair not found."] });
        return dentist;
    }

    private static AppointmentDto Map(Appointment a, string patient, string dentist) =>
        new(a.Id, a.PatientId, patient, a.DentistId, dentist, a.StartsAt, a.EndsAt, a.Status.ToString(), a.Reason, a.ChairId);
}
