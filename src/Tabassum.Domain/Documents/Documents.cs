using Tabassum.Domain.Common;

namespace Tabassum.Domain.Documents;

public enum DocumentKind { Consent = 0, Contract = 1, Act = 2, Memo = 3, Other = 4 }
public enum DocumentStatus { Draft = 0, Signed = 1, Voided = 2 }

/// <summary>
/// Text of a printable form. Plain text with {{placeholders}}, never HTML. UNVALIDATED until a clinician approves it;
/// any change of the text raises the version and clears the approval. Archived, never deleted.
/// </summary>
public sealed class DocumentTemplate : Entity, ITenantOwned
{
    public const int MaxBody = 20000;
    public Guid OrganizationId { get; set; }
    public DocumentKind Kind { get; private set; }
    public string Title { get; private set; } = string.Empty;
    public string Body { get; private set; } = string.Empty;
    public string Language { get; private set; } = "ru";
    public int Version { get; private set; } = 1;
    /// <summary>Set for shipped starter texts so that they are added only once per language.</summary>
    public string? StarterKey { get; private set; }
    public bool IsArchived { get; private set; }
    public Guid? ApprovedById { get; private set; }
    public DateTimeOffset? ApprovedAt { get; private set; }
    public bool IsApproved => ApprovedAt is not null;

    public static DocumentTemplate Create(DocumentKind kind, string title, string body, string language, string? starterKey = null)
    {
        var t = new DocumentTemplate { StarterKey = starterKey };
        t.Set(kind, title, body, language);
        return t;
    }

    public void Update(DocumentKind kind, string title, string body, string language)
    {
        if (IsArchived) throw new InvalidOperationException("An archived template cannot be changed.");
        Set(kind, title, body, language);
        Version++; ApprovedById = null; ApprovedAt = null;
    }

    public void Approve(Guid by, DateTimeOffset at)
    {
        if (IsArchived) throw new InvalidOperationException("An archived template cannot be approved.");
        if (IsApproved) throw new InvalidOperationException("The template is already approved.");
        ApprovedById = by; ApprovedAt = at;
    }

    public void SetArchived(bool archived) => IsArchived = archived;

    private void Set(DocumentKind kind, string title, string body, string language)
    {
        if (string.IsNullOrWhiteSpace(title) || title.Trim().Length > 200) throw new ArgumentException("Title is required (max 200).", nameof(title));
        if (string.IsNullOrWhiteSpace(body) || body.Length > MaxBody) throw new ArgumentException($"Text is required (max {MaxBody}).", nameof(body));
        if (language is not ("ru" or "tg" or "en")) throw new ArgumentException("Unsupported language.", nameof(language));
        Kind = kind; Title = title.Trim(); Body = body.Replace("\r\n", "\n").Trim(); Language = language;
    }
}

/// <summary>
/// A document issued to a patient: a snapshot of the filled-in text that never changes. The patient signs the paper copy;
/// the system records who signed and when (this is NOT an electronic signature). Corrections: void with a reason and issue a new one.
/// </summary>
public sealed class PatientDocument : Entity, ITenantOwned
{
    public Guid OrganizationId { get; set; }
    public Guid PatientId { get; private set; }
    public Guid TemplateId { get; private set; }
    public int TemplateVersion { get; private set; }
    /// <summary>Whether a clinician had approved the text when the document was issued.</summary>
    public bool TextApproved { get; private set; }
    public Guid? PlanId { get; private set; }
    /// <summary>Issued with a plan or from a text with clinical placeholders: reading it needs clinical access.</summary>
    public bool NeedsClinical { get; private set; }
    /// <summary>The voided document this one was issued instead of.</summary>
    public Guid? ReplacesId { get; private set; }
    public DocumentKind Kind { get; private set; }
    public string Title { get; private set; } = string.Empty;
    public string Body { get; private set; } = string.Empty;
    public string Language { get; private set; } = "ru";
    public Guid CreatedById { get; private set; }
    public DocumentStatus Status { get; private set; } = DocumentStatus.Draft;
    public string? SignedBy { get; private set; }
    public DateTimeOffset? SignedAt { get; private set; }
    public Guid? SignatureRecordedById { get; private set; }
    public string? VoidReason { get; private set; }
    public Guid? VoidedById { get; private set; }
    public DateTimeOffset? VoidedAt { get; private set; }

    public static PatientDocument Issue(Guid patientId, DocumentTemplate template, string renderedBody, Guid? planId, Guid by,
        bool needsClinical = false, Guid? replacesId = null)
    {
        if (template.IsArchived) throw new InvalidOperationException("The template is archived.");
        return new PatientDocument
        {
            PatientId = patientId, TemplateId = template.Id, TemplateVersion = template.Version, TextApproved = template.IsApproved, PlanId = planId,
            NeedsClinical = needsClinical || planId is not null, ReplacesId = replacesId,
            Kind = template.Kind, Title = template.Title, Body = renderedBody, Language = template.Language, CreatedById = by,
        };
    }

    public void RecordSignature(string signedBy, Guid recordedBy, DateTimeOffset at)
    {
        if (Status != DocumentStatus.Draft) throw new InvalidOperationException("Only an unsigned document can be signed.");
        if (!TextApproved) throw new InvalidOperationException("The form text has not been approved by a clinician.");
        if (string.IsNullOrWhiteSpace(signedBy) || signedBy.Trim().Length > 200) throw new ArgumentException("Name of the person who signed is required (max 200).", nameof(signedBy));
        Status = DocumentStatus.Signed; SignedBy = signedBy.Trim(); SignedAt = at; SignatureRecordedById = recordedBy;
    }

    public void Void(string reason, Guid by, DateTimeOffset at)
    {
        if (Status == DocumentStatus.Voided) throw new InvalidOperationException("The document is already voided.");
        if (string.IsNullOrWhiteSpace(reason) || reason.Trim().Length > 500) throw new ArgumentException("A reason is required (max 500).", nameof(reason));
        Status = DocumentStatus.Voided; VoidReason = reason.Trim(); VoidedById = by; VoidedAt = at;
    }
}
