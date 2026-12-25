namespace Tabassum.Contracts;

public sealed record MedicalRecordInput(string Type, string Title, string Content);
public sealed record EditDraftRequest(string Title, string Content);
public sealed record AmendRecordRequest(string Title, string Content, string Reason);
public sealed record ArchiveRecordRequest(string Reason);

public sealed record MedicalRecordVersionDto(int Number, string Title, string Content, Guid AuthorId, string? Reason,
    string State, DateTimeOffset CreatedAt, DateTimeOffset? ApprovedAt, Guid? ApprovedById);

public sealed record MedicalRecordSummaryDto(Guid Id, string Type, string Title, string Status, int CurrentVersion,
    DateTimeOffset CreatedAt, DateTimeOffset UpdatedAt);

public sealed record MedicalRecordDto(Guid Id, Guid PatientId, string Type, string Status, int CurrentVersion,
    string? ArchiveReason, IReadOnlyList<MedicalRecordVersionDto> Versions);

public sealed record ToothEntryInput(int Tooth, string? Surfaces, string Kind, string Code, string? Note, Guid? SourceEntryId);
public sealed record ResolveToothEntryRequest(string Reason);

public sealed record ToothEntryDto(Guid Id, int Tooth, string Surfaces, string Kind, string Code, string? Note,
    Guid RecordedById, DateTimeOffset RecordedAt, Guid? SourceEntryId,
    DateTimeOffset? ResolvedAt, Guid? ResolvedById, string? ResolutionReason);

public sealed record HealthItemInput(string Kind, string Name, string? Severity, string? Note);
public sealed record HealthItemDto(Guid Id, string Kind, string Name, string Severity, string? Note,
    Guid RecordedById, DateTimeOffset RecordedAt, DateTimeOffset? ResolvedAt, Guid? ResolvedById, string? ResolutionReason);

public sealed record TreatmentPlanInput(string Title);
public sealed record TreatmentPlanItemInput(string Description, int? Tooth, decimal Price);
public sealed record AcceptPlanRequest(string ConsentGivenBy);
public sealed record DeclinePlanRequest(string Reason);
public sealed record TreatmentPlanItemDto(Guid Id, string Description, int? Tooth, decimal Price, DateTimeOffset? DoneAt);
public sealed record TreatmentPlanDto(Guid Id, Guid PatientId, string Title, string Status, decimal Total, string? ConsentGivenBy,
    DateTimeOffset? ConsentAt, string? DeclineReason, DateTimeOffset CreatedAt, IReadOnlyList<TreatmentPlanItemDto> Items);
