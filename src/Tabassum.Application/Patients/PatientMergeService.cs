using System.Globalization;
using System.Text.Json;
using Tabassum.Application.Abstractions;
using Tabassum.Application.Patients;
using Tabassum.Contracts;
using Tabassum.Domain.Messaging;
using Tabassum.Domain.Patients;
using Tabassum.Domain.Scheduling;
using Microsoft.EntityFrameworkCore;

namespace Tabassum.Application.Patients;

/// <summary>
/// Duplicate review and merge of patient cards. Merge and undo re-point only the patient reference of related rows;
/// their content, versions, documents and money are never altered. Nothing here returns clinical content.
/// </summary>
public sealed class PatientMergeService(
    IAppDbContext db, ITenantContext tenant, IPatientRowStore rows, IUserDirectory users, IAuditWriter audit, TimeProvider clock)
{
    private const int CandidateLimit = 2000;
    private const int MaxChain = 10;

    private static readonly string[] Fields =
    [
        nameof(Patient.LastName), nameof(Patient.FirstName), nameof(Patient.MiddleName), nameof(Patient.BirthDate), nameof(Patient.Sex),
        nameof(Patient.Phone), nameof(Patient.Email), nameof(Patient.Address), nameof(Patient.Note),
    ];

    private sealed record FieldChange(string Field, string? Before, string? After);

    public async Task<PagedResult<MergeCandidateDto>> CandidatesAsync(int page, int pageSize, CancellationToken ct)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 100);
        var pairs = await rows.FindCandidatePairsAsync(tenant.RequireOrganization(), CandidateLimit, ct);
        var ids = pairs.SelectMany(p => new[] { p.FirstId, p.SecondId }).Distinct().ToList();
        var patients = await db.Patients.AsNoTracking().Where(p => ids.Contains(p.Id)).ToDictionaryAsync(p => p.Id, ct);

        var scored = new List<(Patient First, Patient Second, DuplicateScore Score)>();
        foreach (var pair in pairs)
        {
            if (!patients.TryGetValue(pair.FirstId, out var a) || !patients.TryGetValue(pair.SecondId, out var b)) continue;
            var score = DuplicateScoring.Score(Subject(a), Subject(b));
            if (score.Score < DuplicateScoring.Threshold) continue;
            // The older card is listed first: it is the usual choice of main card.
            scored.Add(a.Number <= b.Number ? (a, b, score) : (b, a, score));
        }
        var items = scored.OrderByDescending(x => x.Score.Score).ThenBy(x => x.First.Number).ThenBy(x => x.Second.Number)
            .Skip((page - 1) * pageSize).Take(pageSize)
            .Select(x => new MergeCandidateDto(Card(x.First), Card(x.Second), x.Score.Score, Reasons(x.Score)))
            .ToList();
        audit.Record("patient.merge.candidates_listed", nameof(Patient));
        await db.SaveChangesAsync(ct);
        return new PagedResult<MergeCandidateDto>(items, scored.Count, page, pageSize);
    }

    public async Task<MergeCompareDto> CompareAsync(Guid masterId, Guid mergedId, CancellationToken ct)
    {
        var org = tenant.RequireOrganization();
        if (masterId == mergedId) throw Refuse("same_card", "A card cannot be merged with itself.");
        var master = await LoadAsync(masterId, ct);
        var merged = await LoadAsync(mergedId, ct);

        var masterCounts = await rows.CountAsync(org, masterId, ct);
        var mergedCounts = (await rows.CountAsync(org, mergedId, ct)).ToDictionary(c => c.EntityName, c => c.Count);
        var counts = masterCounts
            .Select(c => new MergeCountDto(c.EntityName, c.Count, mergedCounts.GetValueOrDefault(c.EntityName)))
            .Where(c => c.Master + c.Merged > 0).ToList();

        var score = DuplicateScoring.Score(Subject(master), Subject(merged));
        var blockers = await BlockersAsync(master, merged, ct);
        var review = await RequiresClinicalReviewAsync(masterId, mergedId, ct);
        audit.Record("patient.merge.compared", nameof(Patient), masterId.ToString());
        audit.Record("patient.merge.compared", nameof(Patient), mergedId.ToString());
        await db.SaveChangesAsync(ct);
        return new MergeCompareDto(Card(master), Card(merged), score.Score, Reasons(score), counts, review, blockers);
    }

    public async Task<PatientMergeDto> MergeAsync(MergePatientsRequest request, CancellationToken ct)
    {
        var org = tenant.RequireOrganization();
        var actor = tenant.UserId ?? throw new ForbiddenException();
        var take = (request.TakeFromMerged ?? []).Distinct(StringComparer.Ordinal).ToList();
        var v = new Validator();
        v.Required(request.Reason, "reason", PatientMerge.MaxReason);
        v.Check(take.All(f => Fields.Contains(f)), "takeFromMerged", "Unknown field.");
        v.ThrowIfInvalid();
        if (request.MasterId == request.MergedId) throw Refuse("same_card", "A card cannot be merged with itself.");

        await using var transaction = await db.BeginTransactionAsync(ct);
        await rows.LockPatientsAsync(org, request.MasterId, request.MergedId, ct);
        var master = await LoadForUpdateAsync(request.MasterId, ct);
        var source = await LoadForUpdateAsync(request.MergedId, ct);

        var confirmation = new Validator();
        confirmation.Check(request.Confirmation?.Trim() == source.Number.ToString(CultureInfo.InvariantCulture),
            "confirmation", "Type the number of the card being merged.");
        confirmation.ThrowIfInvalid();
        var blockers = await BlockersAsync(master, source, ct);
        if (blockers.Count > 0) throw Refuse(blockers[0], "The cards cannot be merged.");

        var changes = new List<FieldChange>();
        foreach (var field in take)
        {
            var before = Read(master, field);
            var after = Read(source, field);
            if (before == after) continue;
            Write(master, field, after);
            changes.Add(new FieldChange(field, before, after));
        }
        master.RefreshSearchText();

        var merge = PatientMerge.Create(master.Id, source.Id, request.Reason, actor, clock.GetUtcNow(), JsonSerializer.Serialize(changes), source.IsArchived);
        db.PatientMerges.Add(merge);
        source.MergedIntoId = master.Id;
        source.IsArchived = true;

        await KeepRefusalsAsync(master.Id, source.Id, actor, ct);
        var moved = 0;
        foreach (var entity in rows.EntityNames)
        {
            foreach (var id in await rows.MoveAllAsync(org, entity, source.Id, master.Id, ct))
            {
                db.PatientMergeRows.Add(PatientMergeRow.Create(merge.Id, entity, id));
                moved++;
            }
        }
        audit.Record("patient.merged", nameof(Patient), master.Id.ToString());
        audit.Record("patient.merged_away", nameof(Patient), source.Id.ToString());
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return await MapAsync(merge, master, source, moved, ct);
    }

    /// <summary>
    /// The latest consent record decides, so a newer grant on one card would silently override a refusal on the other.
    /// A refusal on either card is therefore written again on the main card and wins until the patient agrees anew.
    /// </summary>
    private async Task KeepRefusalsAsync(Guid masterId, Guid sourceId, Guid actor, CancellationToken ct)
    {
        var records = await db.ConsentRecords.AsNoTracking().Where(c => c.PatientId == masterId || c.PatientId == sourceId)
            .OrderByDescending(c => c.RecordedAt).ThenByDescending(c => c.Id).ToListAsync(ct);
        foreach (var channel in records.GroupBy(c => c.Channel))
        {
            var refusal = channel.GroupBy(c => c.PatientId).Select(card => card.First()).FirstOrDefault(c => !c.Granted);
            if (refusal is null || refusal.Id == channel.First().Id) continue;
            db.ConsentRecords.Add(ConsentRecord.Create(masterId, channel.Key, false, refusal.Source, refusal.Note, actor, clock.GetUtcNow()));
        }
    }

    public async Task<PatientMergeDto> UndoAsync(Guid mergeId, string reason, CancellationToken ct)
    {
        var org = tenant.RequireOrganization();
        var actor = tenant.UserId ?? throw new ForbiddenException();
        var v = new Validator();
        v.Required(reason, "reason", PatientMerge.MaxReason);
        v.ThrowIfInvalid();
        var pair = await db.PatientMerges.AsNoTracking().Where(m => m.Id == mergeId)
            .Select(m => new { m.MasterPatientId, m.MergedPatientId }).FirstOrDefaultAsync(ct)
            ?? throw new NotFoundException();

        await using var transaction = await db.BeginTransactionAsync(ct);
        await rows.LockPatientsAsync(org, pair.MasterPatientId, pair.MergedPatientId, ct);
        var merge = await db.PatientMerges.FirstAsync(m => m.Id == mergeId, ct);
        if (merge.UndoneAt is not null) throw Refuse("already_undone", "This merge was already undone.");
        var master = await LoadForUpdateAsync(merge.MasterPatientId, ct);
        var source = await LoadForUpdateAsync(merge.MergedPatientId, ct);
        if (master.MergedIntoId is not null) throw Refuse("undo_master_merged", "The main card was merged further. Undo that merge first.");
        if (source.MergedIntoId != master.Id) throw Refuse("undo_superseded", "The merged card changed since this merge.");

        var journal = (await db.PatientMergeRows.AsNoTracking().Where(r => r.MergeId == mergeId)
                .Select(r => new { r.EntityName, r.RowId }).ToListAsync(ct))
            .GroupBy(r => r.EntityName)
            .Select(g => (Entity: g.Key, Ids: (IReadOnlyList<Guid>)g.Select(r => r.RowId).ToList()))
            .ToList();
        foreach (var (entity, ids) in journal)
        {
            if (!rows.EntityNames.Contains(entity) || await rows.CountElsewhereAsync(org, entity, ids, master.Id, ct) > 0)
                throw Refuse("undo_superseded", "Some records were moved again since this merge.");
        }
        if (await rows.HasOutsideLinksAsync(org, master.Id, journal.SelectMany(j => j.Ids).ToList(), ct))
            throw Refuse("undo_linked", "Newer records of the main card refer to the records that would move back.");

        var moved = 0;
        foreach (var (entity, ids) in journal) moved += await rows.MoveAsync(org, entity, ids, master.Id, source.Id, ct);

        foreach (var change in JsonSerializer.Deserialize<List<FieldChange>>(merge.FieldChanges) ?? [])
        {
            // A value edited after the merge is newer information and stays.
            if (Read(master, change.Field) == change.After) Write(master, change.Field, change.Before);
        }
        master.RefreshSearchText();
        source.MergedIntoId = null;
        source.IsArchived = merge.MergedWasArchived;
        merge.Undo(reason, actor, clock.GetUtcNow());
        audit.Record("patient.merge_undone", nameof(Patient), master.Id.ToString());
        audit.Record("patient.merge_undone", nameof(Patient), source.Id.ToString());
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return await MapAsync(merge, master, source, moved, ct);
    }

    public async Task DismissAsync(Guid first, Guid second, CancellationToken ct)
    {
        var actor = tenant.UserId ?? throw new ForbiddenException();
        if (first == second) throw Refuse("same_card", "A pair needs two different cards.");
        if (await db.Patients.CountAsync(p => p.Id == first || p.Id == second, ct) != 2) throw new NotFoundException();
        var (a, b) = PatientDuplicateDismissal.Order(first, second);
        if (await db.PatientDuplicateDismissals.AnyAsync(d => d.PatientAId == a && d.PatientBId == b, ct)) return;
        db.PatientDuplicateDismissals.Add(PatientDuplicateDismissal.Create(a, b, actor));
        audit.Record("patient.merge.dismissed", nameof(Patient), a.ToString());
        audit.Record("patient.merge.dismissed", nameof(Patient), b.ToString());
        await db.SaveChangesAsync(ct);
    }

    public async Task<PagedResult<PatientMergeDto>> HistoryAsync(int page, int pageSize, CancellationToken ct)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 100);
        var total = await db.PatientMerges.CountAsync(ct);
        var merges = await db.PatientMerges.AsNoTracking().OrderByDescending(m => m.MergedAt)
            .Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ct);
        var mergeIds = merges.Select(m => m.Id).ToList();
        var moved = await db.PatientMergeRows.Where(r => mergeIds.Contains(r.MergeId))
            .GroupBy(r => r.MergeId).Select(g => new { g.Key, Count = g.Count() }).ToDictionaryAsync(g => g.Key, g => g.Count, ct);
        var patientIds = merges.SelectMany(m => new[] { m.MasterPatientId, m.MergedPatientId }).Distinct().ToList();
        var patients = await db.Patients.AsNoTracking().Where(p => patientIds.Contains(p.Id)).ToDictionaryAsync(p => p.Id, ct);
        var names = await UserNamesAsync(ct);
        var items = merges.Select(m => Map(m, patients[m.MasterPatientId], patients[m.MergedPatientId], moved.GetValueOrDefault(m.Id), names)).ToList();
        return new PagedResult<PatientMergeDto>(items, total, page, pageSize);
    }

    /// <summary>Follows the chain of merges so an old link to a card leads to the card that now holds its records.</summary>
    public async Task<PatientMergeInfoDto> InfoAsync(Guid patientId, CancellationToken ct)
    {
        var next = await NextAsync(patientId, ct);
        Guid? target = null;
        for (var hop = 0; hop < MaxChain && next is { } id; hop++)
        {
            target = id;
            next = await NextAsync(id, ct);
        }
        return new PatientMergeInfoDto(patientId, target);
    }

    private async Task<Guid?> NextAsync(Guid patientId, CancellationToken ct)
    {
        var card = await db.Patients.AsNoTracking().Where(p => p.Id == patientId).Select(p => new { p.MergedIntoId }).FirstOrDefaultAsync(ct)
            ?? throw new NotFoundException("Patient not found.");
        return card.MergedIntoId;
    }

    private async Task<Patient> LoadAsync(Guid id, CancellationToken ct) =>
        await db.Patients.AsNoTracking().FirstOrDefaultAsync(p => p.Id == id, ct) ?? throw new NotFoundException("Patient not found.");

    private async Task<Patient> LoadForUpdateAsync(Guid id, CancellationToken ct) =>
        await db.Patients.FirstOrDefaultAsync(p => p.Id == id, ct) ?? throw new NotFoundException("Patient not found.");

    /// <summary>Reason codes that stop a merge, checked for a friendly message; the database constraints remain the authority.</summary>
    private async Task<List<string>> BlockersAsync(Patient master, Patient merged, CancellationToken ct)
    {
        var blockers = new List<string>();
        if (master.MergedIntoId is not null || merged.MergedIntoId is not null) blockers.Add("card_merged");
        else if (master.IsArchived) blockers.Add("card_archived");

        var appointments = await db.Appointments.AsNoTracking()
            .Where(a => (a.PatientId == master.Id || a.PatientId == merged.Id)
                && a.Status != AppointmentStatus.Cancelled && a.Status != AppointmentStatus.NoShow)
            .Select(a => new { a.PatientId, a.StartsAt, a.EndsAt }).ToListAsync(ct);
        var theirs = appointments.Where(a => a.PatientId == merged.Id).ToList();
        if (appointments.Where(a => a.PatientId == master.Id).Any(m => theirs.Any(t => m.StartsAt < t.EndsAt && t.StartsAt < m.EndsAt)))
            blockers.Add("appointment_overlap");

        var waiting = await db.Waitlist.CountAsync(w => (w.PatientId == master.Id || w.PatientId == merged.Id) && w.Status == WaitlistStatus.Waiting, ct);
        if (waiting > 1) blockers.Add("waitlist_duplicate");
        return blockers;
    }

    /// <summary>Only a yes/no leaves this method: the person merging may have no clinical access.</summary>
    private async Task<bool> RequiresClinicalReviewAsync(Guid masterId, Guid mergedId, CancellationToken ct)
    {
        var items = await db.HealthItems.AsNoTracking()
            .Where(h => (h.PatientId == masterId || h.PatientId == mergedId) && h.ResolvedAt == null)
            .Select(h => new { h.PatientId, h.Kind, h.Name }).ToListAsync(ct);
        var master = items.Where(h => h.PatientId == masterId).Select(h => $"{h.Kind}:{h.Name.Trim().ToLowerInvariant()}").ToHashSet();
        var merged = items.Where(h => h.PatientId == mergedId).Select(h => $"{h.Kind}:{h.Name.Trim().ToLowerInvariant()}").ToHashSet();
        return items.Count > 0 && !master.SetEquals(merged);
    }

    private static string? Read(Patient p, string field) => field switch
    {
        nameof(Patient.LastName) => p.LastName,
        nameof(Patient.FirstName) => p.FirstName,
        nameof(Patient.MiddleName) => p.MiddleName,
        nameof(Patient.BirthDate) => p.BirthDate?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
        nameof(Patient.Sex) => p.Sex.ToString(),
        nameof(Patient.Phone) => p.Phone,
        nameof(Patient.Email) => p.Email,
        nameof(Patient.Address) => p.Address,
        nameof(Patient.Note) => p.Note,
        _ => throw new ArgumentException("Unknown field.", nameof(field)),
    };

    private static void Write(Patient p, string field, string? value)
    {
        switch (field)
        {
            case nameof(Patient.LastName): p.LastName = value ?? p.LastName; break;
            case nameof(Patient.FirstName): p.FirstName = value ?? p.FirstName; break;
            case nameof(Patient.MiddleName): p.MiddleName = value; break;
            case nameof(Patient.BirthDate): p.BirthDate = value is null ? null : DateOnly.ParseExact(value, "yyyy-MM-dd", CultureInfo.InvariantCulture); break;
            case nameof(Patient.Sex): p.Sex = Enum.Parse<Sex>(value ?? nameof(Sex.Unspecified)); break;
            case nameof(Patient.Phone): p.Phone = value; break;
            case nameof(Patient.Email): p.Email = value; break;
            case nameof(Patient.Address): p.Address = value; break;
            case nameof(Patient.Note): p.Note = value; break;
            default: throw new ArgumentException("Unknown field.", nameof(field));
        }
    }

    private async Task<Dictionary<Guid, string>> UserNamesAsync(CancellationToken ct) =>
        (await users.ListAsync(tenant.RequireOrganization(), ct)).ToDictionary(u => u.Id, u => u.FullName);

    private async Task<PatientMergeDto> MapAsync(PatientMerge m, Patient master, Patient merged, int moved, CancellationToken ct) =>
        Map(m, master, merged, moved, await UserNamesAsync(ct));

    private static PatientMergeDto Map(PatientMerge m, Patient master, Patient merged, int moved, Dictionary<Guid, string> names) => new(
        m.Id, master.Id, master.Number, Name(master), merged.Id, merged.Number, Name(merged), m.Reason,
        names.GetValueOrDefault(m.MergedById, string.Empty), m.MergedAt, moved, m.UndoneAt, m.UndoReason);

    private static string Name(Patient p) => string.Join(' ', new[] { p.LastName, p.FirstName, p.MiddleName }.Where(s => !string.IsNullOrWhiteSpace(s)));
    private static ConflictException Refuse(string code, string message) => new(message, "merge." + code);
    private static DuplicateSubject Subject(Patient p) => new(p.LastName, p.FirstName, p.MiddleName, p.BirthDate, p.Phone, p.Sex);
    private static List<MergeReasonDto> Reasons(DuplicateScore s) => s.Reasons.Select(r => new MergeReasonDto(r.Code, r.Points)).ToList();

    private static MergeCardDto Card(Patient p) => new(
        p.Id, p.Number, p.LastName, p.FirstName, p.MiddleName, p.BirthDate, p.Sex.ToString(), p.Phone, p.Email, p.Address, p.Note, p.IsArchived, p.CreatedAt);
}
