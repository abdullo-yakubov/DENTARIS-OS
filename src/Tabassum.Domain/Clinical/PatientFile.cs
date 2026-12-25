using Tabassum.Domain.Common;

namespace Tabassum.Domain.Clinical;

public enum FileCategory { Other = 0, XRay = 1, Photo = 2, Document = 3, Lab = 4 }

/// <summary>Result of the optional malware scanner. <see cref="NotScanned"/> is shown honestly when no scanner is configured.</summary>
public enum FileScanStatus { NotScanned = 0, Clean = 1, Infected = 2 }

/// <summary>
/// Metadata of a protected attachment (imaging, scan, document). Bytes live in the file store under a server-generated
/// <see cref="StorageKey"/>; they are never addressable by the client-supplied name. Files are never deleted:
/// archiving hides them with author, time and reason, the bytes are retained. The bytes, name and hash never change;
/// only the descriptive binding (category, visit, tooth, date, description) can be edited.
/// </summary>
public sealed class PatientFile : Entity, ITenantOwned
{
    public const int MaxName = 200;
    public const int MaxDescription = 500;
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
    public FileCategory Category { get; private set; }
    public Guid? AppointmentId { get; private set; }
    public int? ToothFdi { get; private set; }
    public DateOnly? TakenOn { get; private set; }
    public string? Description { get; private set; }
    public FileScanStatus ScanStatus { get; private set; }

    private PatientFile() { }

    public static PatientFile Create(Guid patientId, string fileName, string contentType, long size, string sha256, Guid storageKey, Guid uploadedBy,
        FileScanStatus scan = FileScanStatus.NotScanned) =>
        new() { PatientId = patientId, FileName = fileName, ContentType = contentType, SizeBytes = size, Sha256 = sha256, StorageKey = storageKey, UploadedById = uploadedBy, ScanStatus = scan };

    /// <summary>Replaces the descriptive binding. The caller checks that the appointment belongs to the same patient.</summary>
    public void Describe(FileCategory category, Guid? appointmentId, int? toothFdi, DateOnly? takenOn, string? description)
    {
        if (ArchivedAt is not null) throw new InvalidOperationException("An archived file cannot be edited.");
        if (!Enum.IsDefined(category)) throw new ArgumentException("Unknown category.", nameof(category));
        if (toothFdi is { } tooth && !Fdi.IsValid(tooth)) throw new ArgumentException("Not a valid FDI tooth number.", nameof(toothFdi));
        var text = string.IsNullOrWhiteSpace(description) ? null : description.Trim();
        if (text?.Length > MaxDescription) throw new ArgumentException("Description is too long.", nameof(description));
        Category = category; AppointmentId = appointmentId; ToothFdi = toothFdi; TakenOn = takenOn; Description = text;
    }

    public void Archive(string reason, Guid by, DateTimeOffset at)
    {
        if (ArchivedAt is not null) throw new InvalidOperationException("Already archived.");
        if (string.IsNullOrWhiteSpace(reason)) throw new ArgumentException("A reason is required.", nameof(reason));
        ArchivedAt = at; ArchivedById = by; ArchiveReason = reason.Trim();
    }
}
