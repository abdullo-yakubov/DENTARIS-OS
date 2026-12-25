namespace Tabassum.Contracts;

public sealed record RescheduleAppointmentRequest(DateTimeOffset StartsAt, int DurationMinutes, Guid DentistId, Guid? ChairId = null);

public sealed record ScheduleDayDto(DateOnly Date, DateTimeOffset DayStart, DateTimeOffset DayEnd, int SlotMinutes,
    ScheduleSummaryDto Summary, IReadOnlyList<DentistUtilizationDto> Dentists, IReadOnlyList<ChairUtilizationDto> Chairs,
    IReadOnlyList<ScheduleVisitDto> Visits);

public sealed record ScheduleSummaryDto(int CapacityMinutes, int BookedMinutes, int UtilizationPercent, int Total, int Completed,
    int WaitingNow, int InProgress, int NoShows, int Cancelled, int? AverageWaitMinutes, int? LongestWaitMinutes, int WaitSamples);

public sealed record DentistUtilizationDto(Guid DentistId, string Name, int BookedMinutes, int CapacityMinutes, int UtilizationPercent);

public sealed record ChairUtilizationDto(Guid ChairId, string Name, int BookedMinutes, int CapacityMinutes, int UtilizationPercent);

public sealed record ScheduleVisitDto(Guid Id, Guid PatientId, string PatientName, string? Phone, Guid DentistId, string DentistName,
    Guid? ChairId, string? ChairName, DateTimeOffset StartsAt, DateTimeOffset EndsAt, string Status, string? Reason,
    DateTimeOffset? ArrivedAt, DateTimeOffset? StartedAt, DateTimeOffset? CompletedAt, int? WaitMinutes, int PreviousNoShows);

public sealed record FreeSlotDto(Guid DentistId, string DentistName, DateTimeOffset StartsAt, DateTimeOffset EndsAt, int Score, IReadOnlyList<string> Reasons);

public sealed record SlotCandidateDto(string Source, Guid Id, Guid PatientId, string PatientName, string? Phone, int Score,
    IReadOnlyList<string> Reasons, string? Note);
