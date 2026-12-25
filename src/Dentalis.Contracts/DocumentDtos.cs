namespace Dentalis.Contracts;

public sealed record DocumentTemplateDto(Guid Id, string Kind, string Title, string Body, string Language, int Version, bool IsApproved,
    string? ApprovedByName, DateTimeOffset? ApprovedAt, bool IsArchived, bool IsStarter, DateTimeOffset UpdatedAt);

public sealed record DocumentTemplateInput(string Kind, string Title, string Body, string Language);

/// <summary>Version is the text the approver has read; when given and outdated the approval is refused.</summary>
public sealed record ApproveTemplateRequest(int? Version = null);

public sealed record StarterTemplatesRequest(string Language);

public sealed record DocumentPlaceholderDto(string Key, bool NeedsClinical);

/// <summary>A list row: no body and no patient data. NeedsClinical: reading the text needs clinical access.</summary>
public sealed record PatientDocumentDto(Guid Id, string Kind, string Title, string Language, string Status, bool TextApproved, int TemplateVersion,
    DateTimeOffset CreatedAt, string CreatedByName, string? SignedBy, DateTimeOffset? SignedAt, string? VoidReason, DateTimeOffset? VoidedAt, bool NeedsClinical,
    Guid? ReplacesId = null, bool CanReissue = false);

public sealed record PatientDocumentDetailDto(Guid Id, string Kind, string Title, string Language, string Status, bool TextApproved, int TemplateVersion,
    DateTimeOffset CreatedAt, string CreatedByName, string? SignedBy, DateTimeOffset? SignedAt, string? VoidReason, DateTimeOffset? VoidedAt, bool NeedsClinical,
    string Body, Guid PatientId, string PatientName, string ClinicName, Guid? ReplacesId = null, bool CanReissue = false);

public sealed record IssueDocumentRequest(Guid TemplateId, Guid? PlanId = null);

public sealed record SignDocumentRequest(string SignedBy);

public sealed record VoidDocumentRequest(string Reason);

public sealed record ReissueDocumentRequest(string Reason);
