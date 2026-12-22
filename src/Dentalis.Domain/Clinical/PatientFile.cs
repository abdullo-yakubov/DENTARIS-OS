using Dentalis.Domain.Common;

namespace Dentalis.Domain.Clinical;

/// <summary>
/// Metadata of a protected attachment (imaging, scan, document). Bytes live in the file store under a server-generated
/// <see cref="StorageKey"/>; they are never addressable by the client-supplied name. Files are never deleted:
/// archiving hides them with author, time and reason, the bytes are retained.
/// </summary>
public sealed class PatientFile : Entity, ITenantOwned
{
    public const int MaxName = 200;
    public Guid OrganizationId { get; set; }
    public Guid PatientId { get; private set; }
    public string FileName { get; private set; } = string.Empty;
    public string ContentType { get; private set; } = string.Empty;
    public long SizeBytes { get; private set; }
    public string Sha256 { get; private set; } = string.Empty;
    public Guid StorageKey { get; private set; }
    public Guid UploadedById { get; private set; }
    public DateTimeOffset? ArchivedAt { get; private set; }
    public Guid? ArchivedById { get; private set; }
    public string? ArchiveReason { get; private set; }

    private PatientFile() { }

    public static PatientFile Create(Guid patientId, string fileName, string contentType, long size, string sha256, Guid storageKey, Guid uploadedBy) =>
        new() { PatientId = patientId, FileName = fileName, ContentType = contentType, SizeBytes = size, Sha256 = sha256, StorageKey = storageKey, UploadedById = uploadedBy };

    public void Archive(string reason, Guid by, DateTimeOffset at)
    {
        if (ArchivedAt is not null) throw new InvalidOperationException("Already archived.");
        if (string.IsNullOrWhiteSpace(reason)) throw new ArgumentException("A reason is required.", nameof(reason));
        ArchivedAt = at; ArchivedById = by; ArchiveReason = reason.Trim();
    }
}
