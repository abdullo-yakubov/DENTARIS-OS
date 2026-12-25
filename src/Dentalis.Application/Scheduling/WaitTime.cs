using Dentalis.Domain.Scheduling;

namespace Dentalis.Application.Scheduling;

public static class WaitTime
{
    /// <summary>
    /// Arrived to InProgress, or time waited so far for a patient who is still waiting today.
    /// Null means unknown, which is never the same as zero.
    /// </summary>
    public static int? Minutes(AppointmentStatus status, DateTimeOffset? arrivedAt, DateTimeOffset? startedAt, DateTimeOffset now, TimeZoneInfo zone)
    {
        if (arrivedAt is not { } arrived) return null;
        DateTimeOffset until;
        if (startedAt is { } started) until = started;
        // A visit left in "Arrived" on an earlier day is a forgotten status, not a day-long wait.
        else if (status == AppointmentStatus.Arrived && ClinicTime.LocalDate(arrived, zone) == ClinicTime.LocalDate(now, zone)) until = now;
        else return null;
        return until >= arrived ? (int)(until - arrived).TotalMinutes : null;
    }
}
