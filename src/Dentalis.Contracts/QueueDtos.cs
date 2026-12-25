namespace Dentalis.Contracts;

public sealed record QueueTicketDto(
    Guid Id, Guid AppointmentId, Guid PatientId, string Code, string State, string PatientName, Guid DentistId, string DentistName,
    DateTimeOffset StartsAt, DateTimeOffset ArrivedAt, DateTimeOffset? StartedAt, DateTimeOffset? CalledAt, DateTimeOffset? FinishedAt,
    Guid? ChairId, string? Place, int CallCount, DateTimeOffset? EstimatedStart, int? EstimatedWaitMinutes, int DelayMinutes, string Warning);

public sealed record QueueDto(DateOnly Date, DateTimeOffset ServerTime, IReadOnlyList<QueueTicketDto> Tickets);

public sealed record QueuePlaceDto(Guid ChairId, string Label);

public sealed record QueueCheckInRequest(Guid AppointmentId);

public sealed record QueueCallRequest(Guid? ChairId);

public sealed record QueueBoardSettingsDto(
    string? Title, IReadOnlyList<string> Languages, bool ShowWait, bool SoundDefault, bool HasLink, DateTimeOffset? IssuedAt);

public sealed record QueueBoardSettingsInput(string? Title, IReadOnlyList<string>? Languages, bool ShowWait, bool SoundDefault);

/// <summary>The only moment the token exists outside the holder's link.</summary>
public sealed record QueueBoardTokenDto(string Token, DateTimeOffset IssuedAt);

/// <summary>Everything an anonymous screen may know. No names, reasons or identifiers: keep it that way.</summary>
public sealed record PublicQueueTicketDto(string Code, string State, string? Place, int? EstimatedWaitMinutes, DateTimeOffset? CalledAt);

public sealed record PublicQueueBoardDto(
    string ClinicName, string? Title, IReadOnlyList<string> Languages, bool SoundDefault, string TimeZoneId,
    DateTimeOffset ServerTime, IReadOnlyList<PublicQueueTicketDto> Tickets);
