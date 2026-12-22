using Dentalis.Domain.Common;

namespace Dentalis.Domain.Clinical;

public enum MedicalRecordType { Anamnesis = 0, Examination = 1, TreatmentProtocol = 2, Consent = 3, Recommendation = 4, Note = 5 }

public enum MedicalRecordStatus { Draft = 0, Approved = 1, Amended = 2, Archived = 3 }

public enum VersionState { Draft = 0, Approved = 1 }

/// <summary>
/// An immutable snapshot of a record's content. Only a version still in <see cref="VersionState.Draft"/> may change
/// (the persistence layer rejects any other update or delete).
/// </summary>
public sealed class MedicalRecordVersion : Entity, ITenantOwned
{
    public Guid OrganizationId { get; set; }
    public Guid MedicalRecordId { get; internal set; }
    public int Number { get; internal set; }
    public string Title { get; internal set; } = string.Empty;
    public string Content { get; internal set; } = string.Empty;
    public Guid AuthorId { get; internal set; }
    /// <summary>Why the version was created; mandatory for every version after the first.</summary>
    public string? Reason { get; internal set; }
    public VersionState State { get; internal set; }
    public DateTimeOffset? ApprovedAt { get; internal set; }
    public Guid? ApprovedById { get; internal set; }
}

/// <summary>
/// Clinical document with a Draft → Approved → Amended → Archived life cycle. Content lives only in versions:
/// an approved record is never overwritten, a correction appends a new version carrying author, time and reason.
/// </summary>
public sealed class MedicalRecord : Entity, ITenantOwned
{
    public const int MaxTitle = 200;
    public const int MaxContent = 20_000;

    private readonly List<MedicalRecordVersion> _versions = [];

    public Guid OrganizationId { get; set; }
    public Guid PatientId { get; private set; }
    public MedicalRecordType Type { get; private set; }
    public MedicalRecordStatus Status { get; private set; }
    public int CurrentVersion { get; private set; }
    public Guid CreatedById { get; private set; }
    public DateTimeOffset? ArchivedAt { get; private set; }
    public Guid? ArchivedById { get; private set; }
    public string? ArchiveReason { get; private set; }

    public IReadOnlyList<MedicalRecordVersion> Versions => _versions;

    public static MedicalRecord Start(Guid patientId, MedicalRecordType type, string title, string content, Guid author)
    {
        var r = new MedicalRecord { PatientId = patientId, Type = type, Status = MedicalRecordStatus.Draft, CreatedById = author };
        r.AddVersion(title, content, author, reason: null, VersionState.Draft);
        return r;
    }

    /// <summary>Draft content may be edited freely; nothing else can be.</summary>
    public void EditDraft(string title, string content)
    {
        if (Status != MedicalRecordStatus.Draft) throw new InvalidOperationException("Only a draft can be edited. Use Amend to correct an approved record.");
        var v = Current;
        Validate(title, content);
        v.Title = title.Trim(); v.Content = content;
    }

    public void Approve(Guid by, DateTimeOffset at)
    {
        if (Status != MedicalRecordStatus.Draft) throw new InvalidOperationException("Only a draft can be approved.");
        var v = Current;
        if (string.IsNullOrWhiteSpace(v.Content)) throw new InvalidOperationException("An empty record cannot be approved.");
        v.State = VersionState.Approved; v.ApprovedAt = at; v.ApprovedById = by;
        Status = MedicalRecordStatus.Approved;
    }

    /// <summary>Appends a new approved version; the previous versions stay readable and unchanged.</summary>
    public void Amend(string title, string content, string reason, Guid by, DateTimeOffset at)
    {
        if (Status is not (MedicalRecordStatus.Approved or MedicalRecordStatus.Amended))
            throw new InvalidOperationException("Only an approved record can be amended.");
        if (string.IsNullOrWhiteSpace(reason)) throw new ArgumentException("A reason is required.", nameof(reason));
        var v = AddVersion(title, content, by, reason.Trim(), VersionState.Approved);
        v.ApprovedAt = at; v.ApprovedById = by;
        Status = MedicalRecordStatus.Amended;
    }

    public void Archive(string reason, Guid by, DateTimeOffset at)
    {
        if (Status == MedicalRecordStatus.Archived) throw new InvalidOperationException("The record is already archived.");
        if (string.IsNullOrWhiteSpace(reason)) throw new ArgumentException("A reason is required.", nameof(reason));
        Status = MedicalRecordStatus.Archived; ArchivedAt = at; ArchivedById = by; ArchiveReason = reason.Trim();
    }

    public MedicalRecordVersion Current => _versions.MaxBy(x => x.Number) ?? throw new InvalidOperationException("Record has no versions.");

    private MedicalRecordVersion AddVersion(string title, string content, Guid author, string? reason, VersionState state)
    {
        Validate(title, content);
        var v = new MedicalRecordVersion
        {
            OrganizationId = OrganizationId, MedicalRecordId = Id, Number = ++CurrentVersion,
            Title = title.Trim(), Content = content, AuthorId = author, Reason = reason, State = state,
        };
        _versions.Add(v);
        return v;
    }

    private static void Validate(string title, string content)
    {
        if (string.IsNullOrWhiteSpace(title) || title.Length > MaxTitle) throw new ArgumentException("Invalid title.", nameof(title));
        if (content is null || content.Length > MaxContent) throw new ArgumentException("Invalid content.", nameof(content));
    }
}
