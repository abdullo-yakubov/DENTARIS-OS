namespace Dentalis.Contracts;

public sealed record PatientFileDto(Guid Id, string FileName, string ContentType, long SizeBytes, string Sha256, Guid UploadedById, DateTimeOffset CreatedAt, DateTimeOffset? ArchivedAt, string? ArchiveReason);
public sealed record ArchiveFileRequest(string Reason);
