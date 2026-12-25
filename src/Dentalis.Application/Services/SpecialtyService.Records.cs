using Dentalis.Contracts;
using Dentalis.Domain.Clinical.Specialty;
using Dentalis.Domain.Patients;
using Microsoft.EntityFrameworkCore;

namespace Dentalis.Application.Services;

public sealed partial class SpecialtyService
{
    // Endodontic

    public async Task<IReadOnlyList<EndoRecordDto>> ListEndoAsync(Guid patientId, CancellationToken ct)
    {
        await EnsurePatientAsync(patientId, ct);
        var records = await db.EndoRecords.Where(r => r.PatientId == patientId).ToListAsync(ct);
        var names = await NamesAsync(ct);
        var result = records.OrderBy(r => r.Tooth).ThenByDescending(r => r.SeriesId).ThenByDescending(r => r.Revision)
            .Select(r => Map(r, names)).ToList();
        await AuditViewAsync("endo", patientId, ct);
        return result;
    }

    public async Task<EndoRecordDto> CreateEndoAsync(Guid patientId, EndoInput input, CancellationToken ct)
    {
        await EnsureWritableAsync(patientId, ct);
        await EnsureSessionsAsync(input, ct);
        var record = Domain(() => EndoRecord.Create(patientId, RequireUser(), input.Tooth, Data(input)));
        db.EndoRecords.Add(record);
        audit.Record("clinical.endo.created", nameof(Patient), patientId.ToString());
        await db.SaveChangesAsync(ct);
        return Map(record, await NamesAsync(ct));
    }

    public async Task<EndoRecordDto> UpdateEndoAsync(Guid patientId, Guid id, UpdateEndoRequest r, CancellationToken ct)
    {
        await EnsureWritableAsync(patientId, ct);
        var record = await FindAsync(db.EndoRecords, patientId, id, ct);
        EnsureVersion(db.EndoRecords, record, r.Version);
        if (r.Data.Tooth != record.Tooth)
            throw new ValidationFailedException(new Dictionary<string, string[]> { ["tooth"] = ["The tooth of a record cannot be changed."] });
        await EnsureSessionsAsync(r.Data, ct);
        Domain(() => record.Update(Data(r.Data)));
        audit.Record("clinical.endo.updated", nameof(Patient), patientId.ToString());
        await db.SaveChangesAsync(ct);
        return Map(record, await NamesAsync(ct));
    }

    public async Task<EndoRecordDto> FinalizeEndoAsync(Guid patientId, Guid id, uint version, CancellationToken ct)
    {
        var record = await LockAsync(db.EndoRecords, "endo", patientId, id, version, ct);
        return Map(record, await NamesAsync(ct));
    }

    public async Task<EndoRecordDto> CorrectEndoAsync(Guid patientId, Guid id, string reason, CancellationToken ct)
    {
        var record = await StartCorrectionAsync(db.EndoRecords, "endo", patientId, id, e => e.Correct(RequireUser(), reason), ct);
        return Map(record, await NamesAsync(ct));
    }

    private async Task EnsureSessionsAsync(EndoInput input, CancellationToken ct)
    {
        foreach (var session in input.Sessions ?? [])
            await EnsureNotFutureAsync(session.Date, "sessions", ct);
    }

    private static EndoData Data(EndoInput i) => new(
        i.Pulp, i.Periapical, i.Completed, i.Notes,
        (i.Canals ?? []).Select(c => new EndoCanal(c.Name, c.WorkingLength, c.ReferencePoint, c.MasterFile, c.Taper, c.Technique, c.Material, c.Status)).ToList(),
        (i.Sessions ?? []).Select(s => new EndoSession(s.Date, s.Medicament, s.Notes)).ToList());

    private EndoRecordDto Map(EndoRecord r, IReadOnlyDictionary<Guid, string> names)
    {
        var d = r.Data;
        return new EndoRecordDto(Meta(db.EndoRecords, r, names), new EndoInput(
            r.Tooth, d.Pulp, d.Periapical, d.Completed, d.Notes,
            d.Canals.Select(c => new EndoCanalDto(c.Name, c.WorkingLength, c.ReferencePoint, c.MasterFile, c.Taper, c.Technique, c.Material, c.Status)).ToList(),
            d.Sessions.Select(s => new EndoSessionDto(s.Date, s.Medicament, s.Notes)).ToList()));
    }

    // Implant

    public async Task<IReadOnlyList<ImplantRecordDto>> ListImplantsAsync(Guid patientId, CancellationToken ct)
    {
        await EnsurePatientAsync(patientId, ct);
        var records = await db.ImplantRecords.Where(r => r.PatientId == patientId).ToListAsync(ct);
        var events = await db.ImplantEvents.AsNoTracking().Where(e => e.PatientId == patientId).ToListAsync(ct);
        var names = await NamesAsync(ct);
        var bySeries = events.ToLookup(e => e.SeriesId);
        var result = records.OrderBy(r => r.Tooth).ThenByDescending(r => r.SeriesId).ThenByDescending(r => r.Revision)
            .Select(r => Map(r, bySeries[r.SeriesId], names)).ToList();
        await AuditViewAsync("implant", patientId, ct);
        return result;
    }

    public async Task<ImplantRecordDto> CreateImplantAsync(Guid patientId, CreateImplantRequest r, CancellationToken ct)
    {
        await EnsureWritableAsync(patientId, ct);
        await EnsureNotFutureAsync(r.PlannedOn, "plannedOn", ct);
        var record = Domain(() => ImplantRecord.Create(patientId, RequireUser(), r.Data.Tooth, Data(r.Data)));

        var onTooth = await db.ImplantRecords.AsNoTracking()
            .Where(x => x.PatientId == patientId && x.Tooth == r.Data.Tooth).Select(x => x.SeriesId).Distinct().ToListAsync(ct);
        var history = await db.ImplantEvents.AsNoTracking().Where(e => onTooth.Contains(e.SeriesId)).ToListAsync(ct);
        if (history.GroupBy(e => e.SeriesId).Any(g => ImplantStages.Occupies(ImplantEvent.CurrentStage(g))))
            throw new ConflictException("This tooth position already has an implant.", "specialty.toothOccupied");

        db.ImplantRecords.Add(record);
        db.ImplantEvents.Add(ImplantEvent.Planned(record, r.PlannedOn, RequireUser()));
        audit.Record("clinical.implant.created", nameof(Patient), patientId.ToString());
        await db.SaveChangesAsync(ct);
        return await ImplantDtoAsync(record, ct);
    }

    public async Task<ImplantRecordDto> UpdateImplantAsync(Guid patientId, Guid id, UpdateImplantRequest r, CancellationToken ct)
    {
        await EnsureWritableAsync(patientId, ct);
        var record = await FindAsync(db.ImplantRecords, patientId, id, ct);
        EnsureVersion(db.ImplantRecords, record, r.Version);
        if (r.Data.Tooth != record.Tooth)
            throw new ValidationFailedException(new Dictionary<string, string[]> { ["tooth"] = ["The tooth of a record cannot be changed."] });
        Domain(() => record.Update(Data(r.Data)));
        audit.Record("clinical.implant.updated", nameof(Patient), patientId.ToString());
        await db.SaveChangesAsync(ct);
        return await ImplantDtoAsync(record, ct);
    }

    public async Task<ImplantRecordDto> FinalizeImplantAsync(Guid patientId, Guid id, uint version, CancellationToken ct) =>
        await ImplantDtoAsync(await LockAsync(db.ImplantRecords, "implant", patientId, id, version, ct), ct);

    public async Task<ImplantRecordDto> CorrectImplantAsync(Guid patientId, Guid id, string reason, CancellationToken ct) =>
        await ImplantDtoAsync(
            await StartCorrectionAsync(db.ImplantRecords, "implant", patientId, id, e => e.Correct(RequireUser(), reason), ct), ct);

    public async Task<ImplantRecordDto> AddImplantEventAsync(Guid patientId, Guid id, AddImplantEventRequest r, CancellationToken ct)
    {
        await EnsureWritableAsync(patientId, ct);
        var record = await FindAsync(db.ImplantRecords, patientId, id, ct);
        await EnsureNotFutureAsync(r.Date, "date", ct);
        ImplantStage? stage = null;
        if (!string.IsNullOrEmpty(r.Stage))
        {
            if (!Enum.TryParse<ImplantStage>(r.Stage, ignoreCase: true, out var parsed) || !Enum.IsDefined(parsed))
                throw new ValidationFailedException(new Dictionary<string, string[]> { ["stage"] = ["Unknown value."] });
            stage = parsed;
        }
        var history = await db.ImplantEvents.AsNoTracking().Where(e => e.SeriesId == record.SeriesId).ToListAsync(ct);
        var next = Domain(() => ImplantEvent.Append(history, stage, r.Isq, r.Date, r.Note, RequireUser()));
        db.ImplantEvents.Add(next);
        audit.Record(stage is null ? "clinical.implant.isq_recorded" : "clinical.implant.stage_changed", nameof(Patient), patientId.ToString());
        await db.SaveChangesAsync(ct);
        return await ImplantDtoAsync(record, ct);
    }

    private static ImplantData Data(ImplantInput i) => new(i.System, i.Diameter, i.Length, i.LotNumber, i.InsertionTorque, i.Notes);

    private async Task<ImplantRecordDto> ImplantDtoAsync(ImplantRecord record, CancellationToken ct)
    {
        var events = await db.ImplantEvents.AsNoTracking().Where(e => e.SeriesId == record.SeriesId).ToListAsync(ct);
        return Map(record, events, await NamesAsync(ct));
    }

    private ImplantRecordDto Map(ImplantRecord r, IEnumerable<ImplantEvent> history, IReadOnlyDictionary<Guid, string> names)
    {
        var events = history.OrderBy(e => e.Sequence).ToList();
        var stage = ImplantEvent.CurrentStage(events);
        return new ImplantRecordDto(
            Meta(db.ImplantRecords, r, names),
            new ImplantInput(r.Tooth, r.System, r.Diameter, r.Length, r.LotNumber, r.InsertionTorque, r.Notes),
            stage.ToString().ToLowerInvariant(),
            events.FirstOrDefault(e => e.Stage == ImplantStage.Placed)?.OccurredOn,
            ImplantStages.Next(stage).Select(s => s.ToString().ToLowerInvariant()).ToList(),
            ImplantStages.AcceptsIsq(stage),
            events.Select(e => new ImplantEventDto(
                e.Id, e.Stage?.ToString().ToLowerInvariant(), e.Isq, e.OccurredOn, e.Note, names.GetValueOrDefault(e.AuthorId), e.CreatedAt)).ToList());
    }

    // Orthodontic

    public async Task<IReadOnlyList<OrthoRecordDto>> ListOrthoAsync(Guid patientId, CancellationToken ct)
    {
        await EnsurePatientAsync(patientId, ct);
        var records = await db.OrthoRecords.Where(r => r.PatientId == patientId).ToListAsync(ct);
        var visits = await db.OrthoVisits.AsNoTracking().Where(v => v.PatientId == patientId).ToListAsync(ct);
        var names = await NamesAsync(ct);
        var bySeries = visits.ToLookup(v => v.SeriesId);
        var result = records.OrderByDescending(r => r.SeriesId).ThenByDescending(r => r.Revision)
            .Select(r => Map(r, bySeries[r.SeriesId], names)).ToList();
        await AuditViewAsync("ortho", patientId, ct);
        return result;
    }

    public async Task<OrthoRecordDto> CreateOrthoAsync(Guid patientId, OrthoInput input, CancellationToken ct)
    {
        await EnsureWritableAsync(patientId, ct);
        var record = Domain(() => OrthoRecord.Create(patientId, RequireUser(), Data(input)));
        db.OrthoRecords.Add(record);
        audit.Record("clinical.ortho.created", nameof(Patient), patientId.ToString());
        await db.SaveChangesAsync(ct);
        return await OrthoDtoAsync(record, ct);
    }

    public async Task<OrthoRecordDto> UpdateOrthoAsync(Guid patientId, Guid id, UpdateOrthoRequest r, CancellationToken ct)
    {
        await EnsureWritableAsync(patientId, ct);
        var record = await FindAsync(db.OrthoRecords, patientId, id, ct);
        EnsureVersion(db.OrthoRecords, record, r.Version);
        Domain(() => record.Update(Data(r.Data)));
        audit.Record("clinical.ortho.updated", nameof(Patient), patientId.ToString());
        await db.SaveChangesAsync(ct);
        return await OrthoDtoAsync(record, ct);
    }

    public async Task<OrthoRecordDto> FinalizeOrthoAsync(Guid patientId, Guid id, uint version, CancellationToken ct) =>
        await OrthoDtoAsync(await LockAsync(db.OrthoRecords, "ortho", patientId, id, version, ct), ct);

    public async Task<OrthoRecordDto> CorrectOrthoAsync(Guid patientId, Guid id, string reason, CancellationToken ct) =>
        await OrthoDtoAsync(
            await StartCorrectionAsync(db.OrthoRecords, "ortho", patientId, id, e => e.Correct(RequireUser(), reason), ct), ct);

    public async Task<OrthoRecordDto> AddOrthoVisitAsync(Guid patientId, Guid id, AddOrthoVisitRequest r, CancellationToken ct)
    {
        await EnsureWritableAsync(patientId, ct);
        var record = await FindAsync(db.OrthoRecords, patientId, id, ct);
        await EnsureNotFutureAsync(r.Date, "date", ct);
        var visit = Domain(() => OrthoVisit.Create(record, r.Date, r.UpperWire, r.LowerWire, r.Notes, RequireUser()));
        db.OrthoVisits.Add(visit);
        audit.Record("clinical.ortho.visit_added", nameof(Patient), patientId.ToString());
        await db.SaveChangesAsync(ct);
        return await OrthoDtoAsync(record, ct);
    }

    private static OrthoData Data(OrthoInput i) => new(
        i.AngleRight, i.AngleLeft, i.Overjet, i.Overbite, i.CrowdingUpper, i.CrowdingLower, i.Appliance, i.StartDate, i.PlannedEndDate, i.Notes);

    private async Task<OrthoRecordDto> OrthoDtoAsync(OrthoRecord record, CancellationToken ct)
    {
        var visits = await db.OrthoVisits.AsNoTracking().Where(v => v.SeriesId == record.SeriesId).ToListAsync(ct);
        return Map(record, visits, await NamesAsync(ct));
    }

    private OrthoRecordDto Map(OrthoRecord r, IEnumerable<OrthoVisit> visits, IReadOnlyDictionary<Guid, string> names) => new(
        Meta(db.OrthoRecords, r, names),
        new OrthoInput(r.AngleRight, r.AngleLeft, r.Overjet, r.Overbite, r.CrowdingUpper, r.CrowdingLower, r.Appliance, r.StartDate, r.PlannedEndDate, r.Notes),
        visits.OrderBy(v => v.VisitDate).ThenBy(v => v.Id)
            .Select(v => new OrthoVisitDto(v.Id, v.VisitDate, v.UpperWire, v.LowerWire, v.Notes, names.GetValueOrDefault(v.AuthorId), v.CreatedAt))
            .ToList());
}
