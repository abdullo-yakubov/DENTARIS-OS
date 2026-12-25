using Tabassum.Application.Abstractions;
using Tabassum.Domain.Scheduling;
using Microsoft.EntityFrameworkCore;

namespace Tabassum.Application.Scheduling;

public sealed record QueueRow(QueueTicket Ticket, Appointment Appointment, QueueView View, QueueEstimate? Estimate);

/// <summary>One reading of the day's queue, shared by the staff page and the public screen so both show the same figures.</summary>
internal static class QueueReader
{
    public static async Task<IReadOnlyList<QueueRow>> ReadAsync(IAppDbContext db, DateOnly date, Guid? clinicId, DateTimeOffset now, CancellationToken ct)
    {
        var joined = await (
            from t in db.QueueTickets.AsNoTracking()
            join a in db.Appointments.AsNoTracking() on t.AppointmentId equals a.Id
            where t.LocalDate == date && (clinicId == null || t.ClinicId == clinicId)
            orderby t.ClinicId, t.Number
            select new { t, a }).ToListAsync(ct);

        var rows = joined
            .Select(x => new QueueRow(x.t, x.a, QueueRules.Effective(x.t.State, x.a.Status), null))
            .Where(x => x.View != QueueView.Removed)
            .ToList();

        var dentists = rows.Select(r => r.Appointment.DentistId).Distinct().ToList();
        // A visit in progress blocks the dentist whether or not its patient holds a ticket.
        var since = now.AddHours(-12);
        var busy = await db.Appointments.AsNoTracking()
            .Where(a => dentists.Contains(a.DentistId) && a.Status == AppointmentStatus.InProgress && a.StartedAt != null && a.StartedAt > since)
            .Select(a => new { a.DentistId, a.StartedAt, a.StartsAt, a.EndsAt })
            .ToListAsync(ct);

        var estimates = QueueEstimator.Compute(now,
            busy.Select(a => new QueueActiveVisit(a.DentistId, a.StartedAt!.Value, Minutes(a.StartsAt, a.EndsAt))),
            rows.Where(r => r.View is QueueView.Waiting or QueueView.Called).Select(r => new QueueEstimateInput(
                r.Ticket.Id, r.Appointment.DentistId, r.Appointment.StartsAt, Minutes(r.Appointment.StartsAt, r.Appointment.EndsAt),
                r.Ticket.ArrivedAt, r.Ticket.Number, r.View == QueueView.Called ? r.Ticket.CalledAt : null)));

        return rows.Select(r => r with { Estimate = estimates.GetValueOrDefault(r.Ticket.Id) }).ToList();
    }

    private static int Minutes(DateTimeOffset from, DateTimeOffset to) => Math.Max(1, (int)Math.Round((to - from).TotalMinutes));
}
