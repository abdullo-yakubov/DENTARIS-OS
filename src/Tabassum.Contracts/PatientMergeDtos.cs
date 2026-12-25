namespace Tabassum.Contracts;

public record MergeReasonDto(string Code, int Points);

public record MergeCardDto(
    Guid Id, long Number, string LastName, string FirstName, string? MiddleName, DateOnly? BirthDate, string Sex,
    string? Phone, string? Email, string? Address, string? Note, bool IsArchived, DateTimeOffset CreatedAt);

public record MergeCandidateDto(MergeCardDto First, MergeCardDto Second, int Score, IReadOnlyList<MergeReasonDto> Reasons);

/// <summary>Counts of records per kind on each card. Never carries the records themselves.</summary>
public record MergeCountDto(string Kind, int Master, int Merged);

public record MergeCompareDto(
    MergeCardDto Master, MergeCardDto Merged, int Score, IReadOnlyList<MergeReasonDto> Reasons,
    IReadOnlyList<MergeCountDto> Counts, bool RequiresClinicalReview, IReadOnlyList<string> Blockers);

public record MergePatientsRequest(Guid MasterId, Guid MergedId, IReadOnlyList<string>? TakeFromMerged, string Reason, string Confirmation);

public record DismissDuplicateRequest(Guid PatientAId, Guid PatientBId);

public record UndoMergeRequest(string Reason);

public record PatientMergeDto(
    Guid Id, Guid MasterId, long MasterNumber, string MasterName, Guid MergedId, long MergedNumber, string MergedName,
    string Reason, string MergedBy, DateTimeOffset MergedAt, int MovedRows,
    DateTimeOffset? UndoneAt, string? UndoReason);

/// <summary>Where a card leads: <see cref="MergedIntoId"/> is the main card at the end of the merge chain, if any.</summary>
public record PatientMergeInfoDto(Guid PatientId, Guid? MergedIntoId);
