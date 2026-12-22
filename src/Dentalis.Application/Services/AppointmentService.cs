using Dentalis.Application.Abstractions;
using Dentalis.Contracts;
using Dentalis.Domain.Scheduling;
using Dentalis.Domain.Security;
using Microsoft.EntityFrameworkCore;

namespace Dentalis.Application.Services;

public sealed class AppointmentService(IAppDbContext db, IUserDirectory users, ITenantContext tenant, IAuditWriter audit, TimeProvider clock)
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
        new Validator()
            .Check(r.DurationMinutes is >= 5 and <= 480, nameof(r.DurationMinutes), "Between 5 and 480.")
            .Optional(r.Reason, nameof(r.Reason), 500)
            .Check(r.StartsAt > clock.GetUtcNow().AddYears(-1) && r.StartsAt < clock.GetUtcNow().AddYears(3), nameof(r.StartsAt), "Out of allowed range.")
            .ThrowIfInvalid();
        var org = tenant.RequireOrganization();
        var patient = await db.Patients.AsNoTracking().SingleOrDefaultAsync(p => p.Id == r.PatientId && !p.IsArchived, ct)
            ?? throw new ValidationFailedException(new Dictionary<string, string[]> { [nameof(r.PatientId)] = ["Patient not found."] });
        var dentist = await users.FindAsync(org, r.DentistId, ct);
        if (dentist is null || !dentist.IsActive || !dentist.Roles.Any(x => x is RoleNames.Dentist or RoleNames.Owner))
            throw new ValidationFailedException(new Dictionary<string, string[]> { [nameof(r.DentistId)] = ["Dentist not found."] });

        if (r.ChairId is { } chairId && !await db.Chairs.AnyAsync(c => c.Id == chairId && c.IsActive, ct))
            throw new ValidationFailedException(new Dictionary<string, string[]> { [nameof(r.ChairId)] = ["Chair not found."] });

        var a = new Appointment { ClinicId = patient.ClinicId, ChairId = r.ChairId, PatientId = patient.Id, DentistId = dentist.Id, Reason = r.Reason?.Trim() };
        a.SetTime(r.StartsAt, r.StartsAt.AddMinutes(r.DurationMinutes));
        db.Appointments.Add(a);
        audit.Record("appointment.created", nameof(Appointment), a.Id.ToString());
        await db.SaveChangesAsync(ct); // overlap is rejected atomically by a PostgreSQL exclusion constraint -> ConflictException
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
        try { a.ChangeStatus(next); } catch (InvalidOperationException e) { throw new ConflictException(e.Message); }
        audit.Record($"appointment.status:{next}", nameof(Appointment), id.ToString());
        await db.SaveChangesAsync(ct);
    }

    private static AppointmentDto Map(Appointment a, string patient, string dentist) =>
        new(a.Id, a.PatientId, patient, a.DentistId, dentist, a.StartsAt, a.EndsAt, a.Status.ToString(), a.Reason, a.ChairId);
}
