using Tabassum.Domain.Common;

namespace Tabassum.Domain.Scheduling;

public enum AppointmentStatus { Scheduled = 0, Confirmed = 1, Arrived = 2, InProgress = 3, Completed = 4, Cancelled = 5, NoShow = 6 }

public sealed class Appointment : Entity, ITenantOwned
{
    public Guid OrganizationId { get; set; }
    public Guid ClinicId { get; set; }
    public Guid PatientId { get; set; }
    public Guid DentistId { get; set; }
    /// <summary>Optional reserved chair; double-booking is rejected by a PostgreSQL exclusion constraint.</summary>
    public Guid? ChairId { get; set; }
    public DateTimeOffset StartsAt { get; private set; }
    public DateTimeOffset EndsAt { get; private set; }
    public AppointmentStatus Status { get; private set; } = AppointmentStatus.Scheduled;
    public string? Reason { get; set; }
    public string? CancellationReason { get; private set; }
    /// <summary>First entry into Arrived / InProgress / Completed. Null when unknown (rows older than these columns).</summary>
    public DateTimeOffset? ArrivedAt { get; private set; }
    public DateTimeOffset? StartedAt { get; private set; }
    public DateTimeOffset? CompletedAt { get; private set; }

    public bool IsActive => Status is not (AppointmentStatus.Cancelled or AppointmentStatus.NoShow);

    public void SetTime(DateTimeOffset startsAt, DateTimeOffset endsAt)
    {
        if (endsAt <= startsAt) throw new ArgumentException("End must be after start.");
        StartsAt = startsAt.ToUniversalTime();
        EndsAt = endsAt.ToUniversalTime();
    }

    public void Cancel(string reason)
    {
        if (Status is AppointmentStatus.Completed) throw new InvalidOperationException("Completed appointment cannot be cancelled.");
        Status = AppointmentStatus.Cancelled;
        CancellationReason = reason;
    }

    /// <summary>Moves a visit that has not started. A new start time needs a new confirmation by the patient.</summary>
    public void Reschedule(DateTimeOffset startsAt, DateTimeOffset endsAt, Guid dentistId, Guid? chairId)
    {
        if (Status is not (AppointmentStatus.Scheduled or AppointmentStatus.Confirmed))
            throw new InvalidOperationException($"A visit in status {Status} cannot be moved.");
        var previousStart = StartsAt;
        SetTime(startsAt, endsAt);
        DentistId = dentistId;
        ChairId = chairId;
        if (StartsAt == previousStart) return;
        Status = AppointmentStatus.Scheduled;
        // Timestamps (possible after a status was rolled back) belong to the old time.
        ArrivedAt = StartedAt = CompletedAt = null;
    }

    public void ChangeStatus(AppointmentStatus next, DateTimeOffset? now = null)
    {
        if (Status is AppointmentStatus.Cancelled or AppointmentStatus.Completed or AppointmentStatus.NoShow)
            throw new InvalidOperationException($"Cannot change status from {Status}.");
        if (next == AppointmentStatus.Cancelled) throw new InvalidOperationException("Use Cancel with a reason.");
        Status = next;
        var at = now?.ToUniversalTime();
        if (next == AppointmentStatus.Arrived) ArrivedAt ??= at;
        else if (next == AppointmentStatus.InProgress) StartedAt ??= at;
        else if (next == AppointmentStatus.Completed) CompletedAt ??= at;
    }
}
