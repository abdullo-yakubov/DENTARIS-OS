using Dentalis.Domain.Common;

namespace Dentalis.Domain.Scheduling;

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

    public void ChangeStatus(AppointmentStatus next)
    {
        if (Status is AppointmentStatus.Cancelled or AppointmentStatus.Completed or AppointmentStatus.NoShow)
            throw new InvalidOperationException($"Cannot change status from {Status}.");
        if (next == AppointmentStatus.Cancelled) throw new InvalidOperationException("Use Cancel with a reason.");
        Status = next;
    }
}
