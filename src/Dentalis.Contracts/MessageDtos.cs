namespace Dentalis.Contracts;

public sealed record ConsentRecordDto(string Channel, bool Granted, string Source, string? Note, DateTimeOffset RecordedAt, string? RecordedByName);

public sealed record PatientConsentDto(Guid PatientId, IReadOnlyList<ConsentRecordDto> Current, IReadOnlyList<ConsentRecordDto> History);

public sealed record ConsentInput(string Channel, bool Granted, string Source, string? Note);

public sealed record MessageTemplateDto(string Kind, string Language, string Body, bool IsDefault);

/// <summary>An empty body restores the built-in text.</summary>
public sealed record MessageTemplateInput(string? Body);

public sealed record MessagingSettingsDto(TimeOnly QuietStart, TimeOnly QuietEnd, bool GatewayConnected);

public sealed record MessagingSettingsInput(TimeOnly QuietStart, TimeOnly QuietEnd);

public sealed record OutboxMessageDto(
    Guid Id, Guid PatientId, string PatientName, string Channel, string Kind, string Language, string Address, string Body, string Status,
    DateTimeOffset CreatedAt, DateTimeOffset NotBefore, bool CanSendNow, DateTimeOffset? StatusChangedAt, string? StatusChangedByName, string? StatusReason);

public sealed record PrepareMessageRequest(Guid PatientId, string Kind, string? Channel, string? Language, decimal? Amount);

public sealed record PrepareMessageResultDto(string Outcome, Guid? MessageId);

public sealed record PrepareRemindersResultDto(DateOnly Date, int Prepared, int AlreadyPrepared, int NoConsent, int NoAddress);

public sealed record MessageStatusRequest(string Status, string? Reason);
