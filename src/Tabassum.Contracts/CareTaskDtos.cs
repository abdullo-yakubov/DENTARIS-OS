namespace Tabassum.Contracts;

public sealed record CareTaskDto(
    Guid Id, string Kind, string State, string Priority, DateOnly DueOn, DateOnly? SnoozedUntil,
    Guid? PatientId, string? PatientName, string? PatientPhone, Guid? SubjectId,
    Guid? AssigneeId, string? AssigneeName, string? AssigneeRole,
    string? Title, string? Note, bool Clinical, IReadOnlyDictionary<string, string> Params,
    bool ResolvedBySystem, DateTimeOffset? ClosedAt, DateTimeOffset CreatedAt, int Version);

public sealed record CareTaskCountsDto(int Today, int Overdue, int Upcoming, int Snoozed);

public sealed record CareTaskListDto(IReadOnlyList<CareTaskDto> Items, CareTaskCountsDto Counts, IReadOnlyList<string> Kinds, int Total);

public sealed record CareTaskBadgeDto(int Count, int Overdue, int Today);

public sealed record CareTaskEventDto(Guid Id, string Type, Guid? ActorId, string? ActorName, DateTimeOffset At, string? Text);

public sealed record CareTaskDetailDto(CareTaskDto Task, IReadOnlyList<CareTaskEventDto> History);

public sealed record CareAssigneeDto(Guid Id, string Name);

public sealed record CareTaskInput(string Title, string? Note, Guid? PatientId, Guid? AssigneeId, DateOnly? DueOn, string? Priority, bool Clinical);

public sealed record CareTaskVersionRequest(int Version, string? Comment);

public sealed record CareTaskSnoozeRequest(int Version, DateOnly Until);

public sealed record CareTaskAssignRequest(int Version, Guid? AssigneeId);

public sealed record CareTaskCommentRequest(string Text);

public sealed record CareTaskRef(Guid Id, int Version);

public sealed record CareTaskBulkRequest(string Action, DateOnly? Until, IReadOnlyList<CareTaskRef> Items);

public sealed record CareTaskBulkResult(int Updated);

public sealed record CareRuleDto(string Kind, bool Enabled, int Threshold, int MinThreshold, int MaxThreshold, string Priority, int DueInDays, string? AssigneeRole);

public sealed record CareRuleInput(bool Enabled, int Threshold, string Priority, int DueInDays, string? AssigneeRole);

public sealed record CareRuleOverride(string Kind, bool Enabled, int Threshold);

public sealed record CareRulePreviewRequest(IReadOnlyList<CareRuleOverride>? Rules);

/// <summary>Counts are null for kinds the caller is not allowed to see.</summary>
public sealed record CareRunRowDto(string Kind, int? Created, int? Resolved);

public sealed record CareRunResultDto(IReadOnlyList<CareRunRowDto> Rows);

public sealed record SterilizationCycleStatusDto(
    Guid Id, Guid EquipmentId, string EquipmentName, string BatchCode, string PackLabel, string Program, DateTimeOffset RunAt,
    bool Passed, string? Note, string? RecallReason, DateTimeOffset? RecalledAt, DateOnly ExpiresOn, int Visits);

public sealed record SterilizationUseDto(
    Guid Id, Guid CycleId, string BatchCode, string PackLabel, DateTimeOffset RunAt, string EquipmentName, bool Failed,
    DateTimeOffset RecordedAt, string? RecordedByName, bool Cancelled, string? CancelReason, string? CancelledByName, DateTimeOffset? CancelledAt);

public sealed record SterilizationLinkRequest(Guid CycleId);

public sealed record SterilizationReasonRequest(string Reason);

public sealed record SterilizationExposureDto(Guid UseId, Guid AppointmentId, DateTimeOffset VisitAt, Guid? PatientId, string? PatientName, long? PatientNumber, string? Phone);

public sealed record SterilizationExposureReportDto(Guid CycleId, string BatchCode, bool Failed, bool NamesHidden, IReadOnlyList<SterilizationExposureDto> Visits);

public sealed record SterilizationAlertDto(Guid CycleId, string BatchCode, string PackLabel, string Reason, DateTimeOffset RecalledAt, int Visits);
