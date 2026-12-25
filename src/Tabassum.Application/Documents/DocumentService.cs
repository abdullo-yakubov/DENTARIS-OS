using Tabassum.Application.Abstractions;
using Tabassum.Application.Documents;
using Tabassum.Application.Scheduling;
using Tabassum.Contracts;
using Tabassum.Domain.Clinical;
using Tabassum.Domain.Documents;
using Tabassum.Domain.Patients;
using Tabassum.Domain.Scheduling;
using Microsoft.EntityFrameworkCore;

namespace Tabassum.Application.Documents;

/// <summary>
/// Form templates and documents issued to patients. Route permissions are enforced at the API edge; whether the caller has
/// clinical.read is passed in, because it depends on the document (plan or clinical placeholders).
/// </summary>
public sealed class DocumentService(IAppDbContext db, ITenantContext tenant, IUserDirectory users, IAuditWriter audit, TimeProvider clock)
{
    private const int MaxRendered = 100_000;

    public static IReadOnlyList<DocumentPlaceholderDto> Placeholders() =>
        DocumentRenderer.Placeholders.Select(p => new DocumentPlaceholderDto(p.Key, p.NeedsClinical)).ToList();

    public async Task<IReadOnlyList<DocumentTemplateDto>> ListTemplatesAsync(bool includeArchived, CancellationToken ct)
    {
        var templates = await db.DocumentTemplates.AsNoTracking().Where(t => includeArchived || !t.IsArchived).ToListAsync(ct);
        var names = await NamesAsync(ct);
        return templates.OrderBy(t => t.Language).ThenBy(t => t.Kind).ThenBy(t => t.Title).Select(t => Map(t, names)).ToList();
    }

    public async Task<DocumentTemplateDto> CreateTemplateAsync(DocumentTemplateInput input, CancellationToken ct)
    {
        var kind = ParseKind(input);
        var template = Guard(() => DocumentTemplate.Create(kind, input.Title, input.Body, input.Language));
        db.DocumentTemplates.Add(template);
        return await SaveTemplateAsync(template, "document_template.created", ct);
    }

    public async Task<DocumentTemplateDto> UpdateTemplateAsync(Guid id, DocumentTemplateInput input, CancellationToken ct)
    {
        var kind = ParseKind(input);
        var template = await LoadTemplateAsync(id, ct);
        // Saving the same text again must not silently drop a clinician's approval.
        if (!template.IsArchived && kind == template.Kind && input.Language == template.Language &&
            input.Title.Trim() == template.Title && input.Body.Replace("\r\n", "\n").Trim() == template.Body)
            return Map(template, await NamesAsync(ct));
        Guard(() => template.Update(kind, input.Title, input.Body, input.Language));
        return await SaveTemplateAsync(template, "document_template.updated", ct);
    }

    public async Task<DocumentTemplateDto> ApproveTemplateAsync(Guid id, int? version, CancellationToken ct)
    {
        var template = await LoadTemplateAsync(id, ct);
        if (version is { } v && v != template.Version) throw new ConflictException("The text has changed. Read the current version before approving.", "documents.text_changed");
        if (template.IsArchived) throw TemplateArchived();
        Guard(() => template.Approve(RequireUser(), clock.GetUtcNow()));
        return await SaveTemplateAsync(template, "document_template.approved", ct);
    }

    public async Task<DocumentTemplateDto> SetTemplateArchivedAsync(Guid id, bool archived, CancellationToken ct)
    {
        var template = await LoadTemplateAsync(id, ct);
        if (template.IsArchived == archived) return Map(template, await NamesAsync(ct));
        template.SetArchived(archived);
        return await SaveTemplateAsync(template, archived ? "document_template.archived" : "document_template.restored", ct);
    }

    /// <summary>Adds the starter texts of one language that the organization does not have yet. They are never approved.</summary>
    public async Task<IReadOnlyList<DocumentTemplateDto>> AddStartersAsync(StarterTemplatesRequest r, CancellationToken ct)
    {
        var starters = StarterTexts.For(r.Language ?? "");
        new Validator().Check(starters.Count > 0, nameof(r.Language), "Unsupported language.").ThrowIfInvalid();
        var existing = await db.DocumentTemplates.Where(t => t.Language == r.Language && t.StarterKey != null).Select(t => t.StarterKey!).ToListAsync(ct);
        var added = starters.Where(s => !existing.Contains(s.Key))
            .Select(s => DocumentTemplate.Create(s.Kind, s.Title, s.Body, s.Language, s.Key)).ToList();
        if (added.Count == 0) return [];
        db.DocumentTemplates.AddRange(added);
        audit.Record("document_template.starters_added", nameof(DocumentTemplate));
        await db.SaveChangesAsync(ct);
        var names = await NamesAsync(ct);
        return added.Select(t => Map(t, names)).ToList();
    }

    public async Task<IReadOnlyList<PatientDocumentDto>> ListAsync(Guid patientId, bool clinical, CancellationToken ct)
    {
        if (!await db.Patients.AnyAsync(p => p.Id == patientId, ct)) throw new NotFoundException();
        var documents = await db.PatientDocuments.AsNoTracking().Where(d => d.PatientId == patientId).OrderByDescending(d => d.CreatedAt).ToListAsync(ct);
        var names = await NamesAsync(ct);
        audit.Record("documents.listed", nameof(Patient), patientId.ToString());
        await db.SaveChangesAsync(ct);
        var ready = await ApprovedTemplatesAsync(documents, ct);
        return documents.Select(d => Map(d, names, clinical, CanReissue(d, ready, clinical))).ToList();
    }

    public async Task<PatientDocumentDetailDto> IssueAsync(Guid patientId, IssueDocumentRequest r, bool clinical, CancellationToken ct)
    {
        if (r.PlanId is not null && !clinical) throw new ForbiddenException("Clinical access is required to include a treatment plan.");
        var patient = await LoadActivePatientAsync(patientId, ct);
        var template = await LoadTemplateAsync(r.TemplateId, ct);
        var (document, clinicName, names) = await FillAsync(patient, template, r.PlanId, clinical, null, ct);
        db.PatientDocuments.Add(document);
        audit.Record("document.issued", nameof(PatientDocument), document.Id.ToString());
        await db.SaveChangesAsync(ct);
        return Detail(Map(document, names, clinical, false), document, patient, clinicName);
    }

    /// <summary>
    /// Replaces a document issued from an unapproved text once the template has been approved: the old one is voided with
    /// the reason and the new one points at it. Both changes are saved together; a document can be replaced only once.
    /// </summary>
    public async Task<PatientDocumentDetailDto> ReissueAsync(Guid id, ReissueDocumentRequest r, bool clinical, CancellationToken ct)
    {
        var old = await db.PatientDocuments.SingleOrDefaultAsync(d => d.Id == id, ct) ?? throw new NotFoundException();
        EnsureReadable(old, clinical);
        if (old.Status == DocumentStatus.Voided) throw AlreadyVoided();
        if (old.TextApproved) throw new ConflictException("Only a document with an unapproved text can be re-issued.", "documents.not_reissuable");
        var patient = await LoadActivePatientAsync(old.PatientId, ct);
        var template = await LoadTemplateAsync(old.TemplateId, ct);
        if (template.IsArchived) throw TemplateArchived();
        if (!template.IsApproved) throw new ConflictException("The form text has not been approved by a clinician.", "documents.text_not_approved");
        var (document, clinicName, names) = await FillAsync(patient, template, old.PlanId, clinical, old.Id, ct);
        Guard(() => old.Void(r.Reason, RequireUser(), clock.GetUtcNow()));
        db.PatientDocuments.Add(document);
        audit.Record("document.voided", nameof(PatientDocument), old.Id.ToString());
        audit.Record("document.reissued", nameof(PatientDocument), document.Id.ToString());
        await db.SaveChangesAsync(ct);
        return Detail(Map(document, names, clinical, false), document, patient, clinicName);
    }

    private async Task<Patient> LoadActivePatientAsync(Guid patientId, CancellationToken ct)
    {
        var patient = await db.Patients.AsNoTracking().SingleOrDefaultAsync(p => p.Id == patientId, ct) ?? throw new NotFoundException();
        return patient.IsArchived ? throw PatientArchived() : patient;
    }

    private async Task<(PatientDocument Document, string? ClinicName, Dictionary<Guid, string> Names)> FillAsync(
        Patient patient, DocumentTemplate template, Guid? wantedPlanId, bool clinical, Guid? replacesId, CancellationToken ct)
    {
        if (template.IsArchived) throw TemplateArchived();
        // Nobody issues a text they would not be allowed to read afterwards.
        var needsClinical = wantedPlanId is not null || DocumentRenderer.NeedsClinical(template.Body);
        if (needsClinical && !clinical) throw new ForbiddenException("Clinical access is required for this form.");
        var patientId = patient.Id;

        var organization = await db.Organizations.AsNoTracking().Select(o => new { o.TimeZoneId, o.CurrencyCode }).SingleOrDefaultAsync(ct)
            ?? throw new NotFoundException();
        var zone = TimeZoneInfo.FindSystemTimeZoneById(organization.TimeZoneId);
        var today = ClinicTime.LocalDate(clock.GetUtcNow(), zone);

        TreatmentPlan? plan = null;
        List<PlanLine>? lines = null;
        if (wantedPlanId is { } planId)
        {
            plan = await db.TreatmentPlans.AsNoTracking().SingleOrDefaultAsync(p => p.Id == planId && p.PatientId == patientId, ct)
                ?? throw new NotFoundException();
            if (plan.Status is PlanStatus.Draft or PlanStatus.Declined)
                throw new ConflictException("Only a proposed, accepted or completed plan can be printed.", "documents.plan_status");
            var items = await db.TreatmentPlanItems.AsNoTracking().Where(i => i.PlanId == planId).OrderBy(i => i.CreatedAt).ToListAsync(ct);
            // An act states what has been done, never what is only planned.
            if (template.Kind == DocumentKind.Act) items = items.Where(i => i.DoneAt is not null).ToList();
            if (items.Count == 0) throw new ConflictException("The plan has no items to include.", "documents.plan_empty");
            lines = items.Select(i => new PlanLine(i.Description, i.Tooth, i.Price)).ToList();
        }

        var names = await NamesAsync(ct);
        var dentistId = plan?.CreatedById ?? await TodaysDentistAsync(patientId, today, zone, ct);
        var values = new DocumentValues(today, organization.CurrencyCode)
        {
            ClinicName = await ClinicNameAsync(patient.ClinicId, ct),
            PatientName = FullName(patient),
            BirthDate = patient.BirthDate,
            Phone = patient.Phone,
            Address = patient.Address,
            CardNumber = patient.Number,
            DentistName = dentistId is { } id ? names.GetValueOrDefault(id) : null,
            PlanItems = lines,
        };
        var body = DocumentRenderer.Render(template.Body, template.Language, values);
        new Validator().Check(body.Length <= MaxRendered, nameof(IssueDocumentRequest.TemplateId), "The filled-in document is too long.").ThrowIfInvalid();

        var document = Guard(() => PatientDocument.Issue(patientId, template, body, plan?.Id, RequireUser(), needsClinical, replacesId));
        return (document, values.ClinicName, names);
    }

    public async Task<PatientDocumentDetailDto> GetAsync(Guid id, bool clinical, CancellationToken ct)
    {
        var document = await db.PatientDocuments.AsNoTracking().SingleOrDefaultAsync(d => d.Id == id, ct) ?? throw new NotFoundException();
        EnsureReadable(document, clinical);
        var patient = await db.Patients.AsNoTracking().SingleOrDefaultAsync(p => p.Id == document.PatientId, ct) ?? throw new NotFoundException();
        var ready = await ApprovedTemplatesAsync([document], ct);
        var view = Map(document, await NamesAsync(ct), clinical, CanReissue(document, ready, clinical));
        var clinicName = await ClinicNameAsync(patient.ClinicId, ct);
        audit.Record("document.viewed", nameof(PatientDocument), id.ToString());
        await db.SaveChangesAsync(ct);
        return Detail(view, document, patient, clinicName);
    }

    /// <summary>Records that the paper copy was signed. Nobody may attest to a text they are not allowed to read.</summary>
    public async Task<PatientDocumentDto> SignAsync(Guid id, SignDocumentRequest r, bool clinical, CancellationToken ct)
    {
        var document = await db.PatientDocuments.SingleOrDefaultAsync(d => d.Id == id, ct) ?? throw new NotFoundException();
        EnsureReadable(document, clinical);
        if (await db.Patients.AnyAsync(p => p.Id == document.PatientId && p.IsArchived, ct)) throw PatientArchived();
        if (document.Status != DocumentStatus.Draft) throw new ConflictException("Only an unsigned document can be signed.", "documents.not_signable");
        if (!document.TextApproved) throw new ConflictException("The form text has not been approved by a clinician.", "documents.text_not_approved");
        Guard(() => document.RecordSignature(r.SignedBy, RequireUser(), clock.GetUtcNow()));
        audit.Record("document.signed", nameof(PatientDocument), id.ToString());
        await db.SaveChangesAsync(ct);
        return Map(document, await NamesAsync(ct), clinical, false);
    }

    /// <summary>Voiding stays possible for archived patients: a wrong document must always be correctable. The answer has no body.</summary>
    public async Task<PatientDocumentDto> VoidAsync(Guid id, VoidDocumentRequest r, bool clinical, CancellationToken ct)
    {
        var document = await db.PatientDocuments.SingleOrDefaultAsync(d => d.Id == id, ct) ?? throw new NotFoundException();
        if (document.Status == DocumentStatus.Voided) throw AlreadyVoided();
        Guard(() => document.Void(r.Reason, RequireUser(), clock.GetUtcNow()));
        audit.Record("document.voided", nameof(PatientDocument), id.ToString());
        await db.SaveChangesAsync(ct);
        return Map(document, await NamesAsync(ct), clinical, false);
    }

    private static void EnsureReadable(PatientDocument d, bool clinical)
    {
        if (d.NeedsClinical && !clinical) throw new ForbiddenException("Clinical access is required for this document.");
    }

    private static ConflictException PatientArchived() => new("The patient is archived.", "documents.patient_archived");
    private static ConflictException TemplateArchived() => new("The template is archived.", "documents.template_archived");
    private static ConflictException AlreadyVoided() => new("The document is already voided.", "documents.already_voided");

    private async Task<HashSet<Guid>> ApprovedTemplatesAsync(IReadOnlyList<PatientDocument> documents, CancellationToken ct)
    {
        var ids = documents.Where(d => !d.TextApproved && d.Status != DocumentStatus.Voided).Select(d => d.TemplateId).Distinct().ToList();
        if (ids.Count == 0) return [];
        var templates = await db.DocumentTemplates.AsNoTracking().Where(t => ids.Contains(t.Id)).ToListAsync(ct);
        return templates.Where(t => t.IsApproved && !t.IsArchived).Select(t => t.Id).ToHashSet();
    }

    private static bool CanReissue(PatientDocument d, HashSet<Guid> ready, bool clinical) =>
        !d.TextApproved && d.Status != DocumentStatus.Voided && ready.Contains(d.TemplateId) && (clinical || !d.NeedsClinical);

    private async Task<Guid?> TodaysDentistAsync(Guid patientId, DateOnly today, TimeZoneInfo zone, CancellationToken ct)
    {
        var day = ClinicTime.CalendarDay(today, zone);
        var dentists = await db.Appointments.AsNoTracking()
            .Where(a => a.PatientId == patientId && a.StartsAt >= day.Start && a.StartsAt < day.End &&
                        a.Status != AppointmentStatus.Cancelled && a.Status != AppointmentStatus.NoShow)
            .Select(a => a.DentistId).Distinct().Take(2).ToListAsync(ct);
        // With two dentists on the same day the name would be a guess: leave the line blank.
        return dentists.Count == 1 ? dentists[0] : null;
    }

    private async Task<string?> ClinicNameAsync(Guid? clinicId, CancellationToken ct) =>
        await db.Clinics.AsNoTracking().OrderByDescending(c => c.Id == clinicId).ThenByDescending(c => c.IsPrimary)
            .Select(c => c.Name).FirstOrDefaultAsync(ct);

    private async Task<Dictionary<Guid, string>> NamesAsync(CancellationToken ct) =>
        (await users.ListAsync(tenant.RequireOrganization(), ct)).ToDictionary(u => u.Id, u => u.FullName);

    private async Task<DocumentTemplate> LoadTemplateAsync(Guid id, CancellationToken ct) =>
        await db.DocumentTemplates.SingleOrDefaultAsync(t => t.Id == id, ct) ?? throw new NotFoundException();

    private async Task<DocumentTemplateDto> SaveTemplateAsync(DocumentTemplate template, string action, CancellationToken ct)
    {
        audit.Record(action, nameof(DocumentTemplate), template.Id.ToString());
        await db.SaveChangesAsync(ct);
        return Map(template, await NamesAsync(ct));
    }

    private static DocumentKind ParseKind(DocumentTemplateInput input)
    {
        var ok = Enum.TryParse<DocumentKind>(input.Kind, true, out var kind) && Enum.IsDefined(kind);
        new Validator().Check(ok, nameof(input.Kind), "Unknown document kind.")
            .Required(input.Title, nameof(input.Title), 200)
            .Required(input.Body, nameof(input.Body), DocumentTemplate.MaxBody)
            .Required(input.Language, nameof(input.Language), 2)
            .ThrowIfInvalid();
        return kind;
    }

    private Guid RequireUser() => tenant.UserId ?? throw new ForbiddenException("No user context.");

    private static string FullName(Patient p) => string.Join(' ', new[] { p.LastName, p.FirstName, p.MiddleName }.Where(s => !string.IsNullOrWhiteSpace(s)));

    private static DocumentTemplateDto Map(DocumentTemplate t, Dictionary<Guid, string> names) =>
        new(t.Id, t.Kind.ToString(), t.Title, t.Body, t.Language, t.Version, t.IsApproved,
            t.ApprovedById is { } by ? names.GetValueOrDefault(by) : null, t.ApprovedAt, t.IsArchived, t.StarterKey != null, t.UpdatedAt);

    // The void reason of a clinical document is free text written next to clinical content, so it follows the same access rule.
    private static PatientDocumentDto Map(PatientDocument d, Dictionary<Guid, string> names, bool clinical, bool canReissue) =>
        new(d.Id, d.Kind.ToString(), d.Title, d.Language, d.Status.ToString(), d.TextApproved, d.TemplateVersion, d.CreatedAt,
            names.GetValueOrDefault(d.CreatedById) ?? "—", d.SignedBy, d.SignedAt,
            !d.NeedsClinical || clinical ? d.VoidReason : null, d.VoidedAt, d.NeedsClinical, d.ReplacesId, canReissue);

    private static PatientDocumentDetailDto Detail(PatientDocumentDto v, PatientDocument d, Patient p, string? clinicName) =>
        new(v.Id, v.Kind, v.Title, v.Language, v.Status, v.TextApproved, v.TemplateVersion, v.CreatedAt, v.CreatedByName,
            v.SignedBy, v.SignedAt, v.VoidReason, v.VoidedAt, v.NeedsClinical, d.Body, p.Id, FullName(p), clinicName ?? "", v.ReplacesId, v.CanReissue);

    private static void Guard(Action action) => Guard(() => { action(); return true; });

    private static T Guard<T>(Func<T> func)
    {
        try { return func(); }
        catch (InvalidOperationException ex) { throw new ConflictException(ex.Message); }
        catch (ArgumentException ex) { throw new ValidationFailedException(new Dictionary<string, string[]> { [ex.ParamName ?? "request"] = [ex.Message] }); }
    }
}
