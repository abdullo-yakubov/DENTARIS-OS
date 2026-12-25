using Tabassum.Application.Abstractions;
using Tabassum.Contracts;
using Tabassum.Domain.Clinical;
using Tabassum.Domain.Patients;
using Microsoft.EntityFrameworkCore;

namespace Tabassum.Application.Clinical;

/// <summary>
/// Medical records and the tooth chart. Authorization (clinical.read / clinical.write) is enforced at the API edge;
/// tenant isolation by the persistence layer. Every read and write of clinical data is audited.
/// </summary>
public sealed class ClinicalService(IAppDbContext db, ITenantContext tenant, IAuditWriter audit, TimeProvider clock)
{
    // ---------- medical records ----------

    public async Task<IReadOnlyList<MedicalRecordSummaryDto>> ListRecordsAsync(Guid patientId, CancellationToken ct)
    {
        await EnsurePatientAsync(patientId, ct);
        var rows = await db.MedicalRecords.AsNoTracking().Where(r => r.PatientId == patientId)
            .Select(r => new { r.Id, r.Type, r.Status, r.CurrentVersion, r.CreatedAt, r.UpdatedAt, Title = r.Versions.OrderByDescending(v => v.Number).Select(v => v.Title).First() })
            .OrderByDescending(r => r.CreatedAt).ToListAsync(ct);
        audit.Record("clinical.records.listed", nameof(Patient), patientId.ToString());
        await db.SaveChangesAsync(ct);
        return rows.Select(r => new MedicalRecordSummaryDto(r.Id, r.Type.ToString(), r.Title, r.Status.ToString(), r.CurrentVersion, r.CreatedAt, r.UpdatedAt)).ToList();
    }

    public async Task<MedicalRecordDto> GetRecordAsync(Guid patientId, Guid recordId, CancellationToken ct)
    {
        var r = await LoadAsync(patientId, recordId, track: false, ct);
        audit.Record("clinical.record.viewed", nameof(MedicalRecord), recordId.ToString());
        await db.SaveChangesAsync(ct);
        return Map(r);
    }

    public async Task<MedicalRecordDto> CreateRecordAsync(Guid patientId, MedicalRecordInput input, CancellationToken ct)
    {
        await EnsurePatientAsync(patientId, ct);
        var v = new Validator()
            .Check(Enum.TryParse<MedicalRecordType>(input.Type, true, out _), nameof(input.Type), "Invalid value.")
            .Required(input.Title, nameof(input.Title), MedicalRecord.MaxTitle)
            .Check(input.Content is not null && input.Content.Length <= MedicalRecord.MaxContent, nameof(input.Content), "Invalid content.");
        v.ThrowIfInvalid();
        var r = MedicalRecord.Start(patientId, Enum.Parse<MedicalRecordType>(input.Type, true), input.Title, input.Content!, RequireUser());
        db.MedicalRecords.Add(r);
        audit.Record("clinical.record.created", nameof(MedicalRecord), r.Id.ToString());
        await db.SaveChangesAsync(ct);
        return Map(r);
    }

    public async Task<MedicalRecordDto> EditDraftAsync(Guid patientId, Guid recordId, EditDraftRequest req, CancellationToken ct)
    {
        var r = await LoadAsync(patientId, recordId, track: true, ct);
        ValidateText(req.Title, req.Content);
        Domain(() => r.EditDraft(req.Title, req.Content));
        audit.Record("clinical.record.draft_edited", nameof(MedicalRecord), recordId.ToString());
        await db.SaveChangesAsync(ct);
        return Map(r);
    }

    public async Task<MedicalRecordDto> ApproveAsync(Guid patientId, Guid recordId, CancellationToken ct)
    {
        var r = await LoadAsync(patientId, recordId, track: true, ct);
        Domain(() => r.Approve(RequireUser(), clock.GetUtcNow()));
        audit.Record("clinical.record.approved", nameof(MedicalRecord), recordId.ToString());
        await db.SaveChangesAsync(ct);
        return Map(r);
    }

    public async Task<MedicalRecordDto> AmendAsync(Guid patientId, Guid recordId, AmendRecordRequest req, CancellationToken ct)
    {
        new Validator().Required(req.Reason, nameof(req.Reason), 500).ThrowIfInvalid();
        ValidateText(req.Title, req.Content);
        var r = await LoadAsync(patientId, recordId, track: true, ct);
        var known = r.Versions.Count;
        Domain(() => r.Amend(req.Title, req.Content, req.Reason, RequireUser(), clock.GetUtcNow()));
        // Entity ids are client-generated, so EF would treat a version appended to a tracked record as an update; add it explicitly.
        foreach (var v in r.Versions.Skip(known)) db.MedicalRecordVersions.Add(v);
        audit.Record("clinical.record.amended", nameof(MedicalRecord), recordId.ToString());
        await db.SaveChangesAsync(ct);
        return Map(r);
    }

    public async Task ArchiveAsync(Guid patientId, Guid recordId, string reason, CancellationToken ct)
    {
        new Validator().Required(reason, nameof(reason), 500).ThrowIfInvalid();
        var r = await LoadAsync(patientId, recordId, track: true, ct);
        Domain(() => r.Archive(reason, RequireUser(), clock.GetUtcNow()));
        audit.Record("clinical.record.archived", nameof(MedicalRecord), recordId.ToString());
        await db.SaveChangesAsync(ct);
    }

    // ---------- tooth chart ----------

    public async Task<IReadOnlyList<ToothEntryDto>> GetChartAsync(Guid patientId, bool includeResolved, CancellationToken ct)
    {
        await EnsurePatientAsync(patientId, ct);
        var rows = await db.ToothEntries.AsNoTracking()
            .Where(e => e.PatientId == patientId && (includeResolved || e.ResolvedAt == null))
            .OrderBy(e => e.ToothNumber).ThenBy(e => e.CreatedAt).ToListAsync(ct);
        audit.Record(includeResolved ? "clinical.chart.history_viewed" : "clinical.chart.viewed", nameof(Patient), patientId.ToString());
        await db.SaveChangesAsync(ct);
        return rows.Select(MapEntry).ToList();
    }

    public async Task<ToothEntryDto> AddEntryAsync(Guid patientId, ToothEntryInput input, CancellationToken ct)
    {
        await EnsurePatientAsync(patientId, ct);
        var errors = new Validator()
            .Check(Fdi.IsValid(input.Tooth), nameof(input.Tooth), "Not a valid FDI tooth number.")
            .Check(Enum.TryParse<ToothEntryKind>(input.Kind, true, out _), nameof(input.Kind), "Invalid value.")
            .Required(input.Code, nameof(input.Code), 64)
            .Optional(input.Note, nameof(input.Note), 1000);
        var surfacesOk = Fdi.TryParseSurfaces(input.Surfaces, out var surfaces);
        errors.Check(surfacesOk, nameof(input.Surfaces), "Use letters M, O, D, B, L.")
            .Check(input.SourceEntryId is null || string.Equals(input.Kind, nameof(ToothEntryKind.CompletedProcedure), StringComparison.OrdinalIgnoreCase),
                nameof(input.SourceEntryId), "Only a completed procedure may reference a planned one.")
            .ThrowIfInvalid();
        var kind = Enum.Parse<ToothEntryKind>(input.Kind, true);

        ToothEntry? source = null;
        if (input.SourceEntryId is { } sid)
        {
            source = await db.ToothEntries.SingleOrDefaultAsync(e => e.Id == sid && e.PatientId == patientId, ct)
                ?? throw new NotFoundException("Source entry not found.");
            if (source.Kind != ToothEntryKind.PlannedProcedure || !source.IsActive || source.ToothNumber != input.Tooth)
                throw new ConflictException("The source must be an active planned procedure on the same tooth.");
        }

        var user = RequireUser();
        var entry = Domain(() => ToothEntry.Create(patientId, input.Tooth, surfaces, kind, input.Code, input.Note, user, input.SourceEntryId));
        db.ToothEntries.Add(entry);
        // Completing a plan closes it in the same transaction: the plan stays in history, no longer "planned".
        source?.Resolve(user, "Completed", clock.GetUtcNow());
        audit.Record("clinical.chart.entry_added", nameof(ToothEntry), entry.Id.ToString());
        await db.SaveChangesAsync(ct);
        return MapEntry(entry);
    }

    public async Task<ToothEntryDto> ResolveEntryAsync(Guid patientId, Guid entryId, string reason, CancellationToken ct)
    {
        new Validator().Required(reason, nameof(reason), 500).ThrowIfInvalid();
        var e = await db.ToothEntries.SingleOrDefaultAsync(x => x.Id == entryId && x.PatientId == patientId, ct) ?? throw new NotFoundException();
        Domain(() => e.Resolve(RequireUser(), reason, clock.GetUtcNow()));
        audit.Record("clinical.chart.entry_resolved", nameof(ToothEntry), entryId.ToString());
        await db.SaveChangesAsync(ct);
        return MapEntry(e);
    }

    // ---------- medical history (allergies, conditions, contraindications, medications) ----------

    public async Task<IReadOnlyList<HealthItemDto>> ListHealthAsync(Guid patientId, bool includeResolved, CancellationToken ct)
    {
        await EnsurePatientAsync(patientId, ct);
        var rows = await db.HealthItems.AsNoTracking()
            .Where(h => h.PatientId == patientId && (includeResolved || h.ResolvedAt == null))
            .OrderByDescending(h => h.Severity).ThenBy(h => h.Kind).ThenBy(h => h.CreatedAt).ToListAsync(ct);
        audit.Record("clinical.health.viewed", nameof(Patient), patientId.ToString());
        await db.SaveChangesAsync(ct);
        return rows.Select(MapHealth).ToList();
    }

    public async Task<HealthItemDto> AddHealthAsync(Guid patientId, HealthItemInput input, CancellationToken ct)
    {
        await EnsurePatientAsync(patientId, ct);
        new Validator()
            .Check(Enum.TryParse<HealthItemKind>(input.Kind, true, out _), nameof(input.Kind), "Invalid value.")
            .Check(string.IsNullOrWhiteSpace(input.Severity) || Enum.TryParse<HealthSeverity>(input.Severity, true, out _), nameof(input.Severity), "Invalid value.")
            .Required(input.Name, nameof(input.Name), 200)
            .Optional(input.Note, nameof(input.Note), 1000)
            .ThrowIfInvalid();
        var severity = string.IsNullOrWhiteSpace(input.Severity) ? HealthSeverity.Mild : Enum.Parse<HealthSeverity>(input.Severity, true);
        var item = Domain(() => HealthItem.Create(patientId, Enum.Parse<HealthItemKind>(input.Kind, true), input.Name, severity, input.Note, RequireUser()));
        db.HealthItems.Add(item);
        audit.Record("clinical.health.added", nameof(HealthItem), item.Id.ToString());
        await db.SaveChangesAsync(ct);
        return MapHealth(item);
    }

    public async Task<HealthItemDto> ResolveHealthAsync(Guid patientId, Guid itemId, string reason, CancellationToken ct)
    {
        new Validator().Required(reason, nameof(reason), 500).ThrowIfInvalid();
        var h = await db.HealthItems.SingleOrDefaultAsync(x => x.Id == itemId && x.PatientId == patientId, ct) ?? throw new NotFoundException();
        Domain(() => h.Resolve(RequireUser(), reason, clock.GetUtcNow()));
        audit.Record("clinical.health.resolved", nameof(HealthItem), itemId.ToString());
        await db.SaveChangesAsync(ct);
        return MapHealth(h);
    }

    private static HealthItemDto MapHealth(HealthItem h) => new(h.Id, h.Kind.ToString(), h.Name, h.Severity.ToString(), h.Note,
        h.RecordedById, h.CreatedAt, h.ResolvedAt, h.ResolvedById, h.ResolutionReason);

    // ---------- helpers ----------

    private Guid RequireUser() => tenant.UserId ?? throw new ForbiddenException("No user in context.");

    private async Task EnsurePatientAsync(Guid patientId, CancellationToken ct)
    {
        if (!await db.Patients.AnyAsync(p => p.Id == patientId, ct)) throw new NotFoundException();
    }

    private async Task<MedicalRecord> LoadAsync(Guid patientId, Guid recordId, bool track, CancellationToken ct)
    {
        var q = db.MedicalRecords.Include(r => r.Versions).Where(r => r.Id == recordId && r.PatientId == patientId);
        if (!track) q = q.AsNoTracking();
        return await q.SingleOrDefaultAsync(ct) ?? throw new NotFoundException();
    }

    private static void ValidateText(string title, string content) =>
        new Validator().Required(title, nameof(title), MedicalRecord.MaxTitle)
            .Check(content is not null && content.Length <= MedicalRecord.MaxContent, nameof(content), "Invalid content.").ThrowIfInvalid();

    /// <summary>Domain invariant violations are state conflicts from the caller's point of view.</summary>
    private static void Domain(Action action) => Domain<object?>(() => { action(); return null; });
    private static T Domain<T>(Func<T> func)
    {
        try { return func(); }
        catch (InvalidOperationException ex) { throw new ConflictException(ex.Message); }
        catch (ArgumentException ex) { throw new ValidationFailedException(new Dictionary<string, string[]> { [ex.ParamName ?? "request"] = [ex.Message] }); }
    }

    private static MedicalRecordDto Map(MedicalRecord r) => new(r.Id, r.PatientId, r.Type.ToString(), r.Status.ToString(), r.CurrentVersion, r.ArchiveReason,
        r.Versions.OrderBy(v => v.Number).Select(v => new MedicalRecordVersionDto(v.Number, v.Title, v.Content, v.AuthorId, v.Reason, v.State.ToString(), v.CreatedAt, v.ApprovedAt, v.ApprovedById)).ToList());

    private static ToothEntryDto MapEntry(ToothEntry e) => new(e.Id, e.ToothNumber, Fdi.FormatSurfaces(e.Surfaces), e.Kind.ToString(), e.Code, e.Note,
        e.RecordedById, e.CreatedAt, e.SourceEntryId, e.ResolvedAt, e.ResolvedById, e.ResolutionReason);
}
