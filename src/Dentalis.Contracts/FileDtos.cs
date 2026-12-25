namespace Dentalis.Contracts;

public record PatientFileDto(
    Guid Id, string FileName, string ContentType, long SizeBytes, string Sha256, Guid UploadedById,
    DateTimeOffset CreatedAt, DateTimeOffset? ArchivedAt, string? ArchiveReason,
    Guid? AppointmentId, int? ToothFdi, string Category, DateOnly? TakenOn, string? Description, string ScanStatus);

public record ArchiveFileRequest(string Reason);

public record UpdateFileRequest(string Category, Guid? AppointmentId, int? ToothFdi, DateOnly? TakenOn, string? Description);

/// <summary>A visit of the patient, for binding a file to it. No clinical content.</summary>
public record PatientVisitDto(Guid Id, DateTimeOffset StartsAt, string Status);
