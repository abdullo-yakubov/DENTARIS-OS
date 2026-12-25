using Tabassum.Application.Clinical;
using Tabassum.Contracts;
using Tabassum.Domain.Clinical.Specialty;
using Tabassum.Domain.Patients;
using Microsoft.EntityFrameworkCore;

namespace Tabassum.Application.Clinical;

public sealed partial class SpecialtyService
{
    public async Task<IReadOnlyList<PerioExamSummaryDto>> ListPerioAsync(Guid patientId, CancellationToken ct)
    {
        await EnsurePatientAsync(patientId, ct);
        // Tracked on purpose: the row version of each record is read from the change tracker.
        var exams = await db.PerioExams.Where(e => e.PatientId == patientId).ToListAsync(ct);
        var names = await NamesAsync(ct);
        var result = exams
            .OrderByDescending(e => e.ExamDate).ThenByDescending(e => e.SeriesId).ThenByDescending(e => e.Revision)
            .Select(e => new PerioExamSummaryDto(Meta(db.PerioExams, e, names), e.ExamDate, Map(PerioCalculator.Totals(e.Teeth))))
            .ToList();
        await AuditViewAsync("perio", patientId, ct);
        return result;
    }

    public async Task<PerioExamDto> GetPerioAsync(Guid patientId, Guid id, CancellationToken ct)
    {
        await EnsurePatientAsync(patientId, ct);
        var exam = await FindAsync(db.PerioExams, patientId, id, ct);
        var dto = await PerioDtoAsync(exam, ct);
        await AuditViewAsync("perio", patientId, ct);
        return dto;
    }

    public async Task<PerioExamDto> CreatePerioAsync(Guid patientId, PerioExamInput input, CancellationToken ct)
    {
        await EnsureWritableAsync(patientId, ct);
        await EnsureNotFutureAsync(input.ExamDate, "examDate", ct);
        var exam = Domain(() => PerioExam.Create(patientId, RequireUser(), input.ExamDate, input.Notes, Teeth(input)));
        db.PerioExams.Add(exam);
        audit.Record("clinical.perio.created", nameof(Patient), patientId.ToString());
        await db.SaveChangesAsync(ct);
        return await PerioDtoAsync(exam, ct);
    }

    public async Task<PerioExamDto> UpdatePerioAsync(Guid patientId, Guid id, UpdatePerioExamRequest r, CancellationToken ct)
    {
        await EnsureWritableAsync(patientId, ct);
        var exam = await FindAsync(db.PerioExams, patientId, id, ct);
        EnsureVersion(db.PerioExams, exam, r.Version);
        await EnsureNotFutureAsync(r.Data.ExamDate, "examDate", ct);
        Domain(() => exam.Update(r.Data.ExamDate, r.Data.Notes, Teeth(r.Data)));
        audit.Record("clinical.perio.updated", nameof(Patient), patientId.ToString());
        await db.SaveChangesAsync(ct);
        return await PerioDtoAsync(exam, ct);
    }

    public async Task<PerioExamDto> FinalizePerioAsync(Guid patientId, Guid id, uint version, CancellationToken ct) =>
        await PerioDtoAsync(await LockAsync(db.PerioExams, "perio", patientId, id, version, ct), ct);

    public async Task<PerioExamDto> CorrectPerioAsync(Guid patientId, Guid id, string reason, CancellationToken ct) =>
        await PerioDtoAsync(await StartCorrectionAsync(db.PerioExams, "perio", patientId, id, e => e.Correct(RequireUser(), reason), ct), ct);

    private async Task<PerioExamDto> PerioDtoAsync(PerioExam exam, CancellationToken ct)
    {
        var teeth = exam.Teeth;
        return new PerioExamDto(
            Meta(db.PerioExams, exam, await NamesAsync(ct)), exam.ExamDate, exam.Notes,
            teeth.Select(t => new PerioToothDto(t.Tooth, t.Missing, t.Implant, t.Mobility, t.Furcation,
                t.Sites.Select(s => new PerioSiteDto(s.Depth, s.Recession, s.Bleeding, s.Plaque, s.Suppuration)).ToList())).ToList(),
            Map(PerioCalculator.Totals(teeth)),
            await ComparisonAsync(exam, teeth, ct));
    }

    /// <summary>Against the latest finalized version of the closest earlier examination.</summary>
    private async Task<PerioComparisonDto?> ComparisonAsync(PerioExam exam, IReadOnlyList<PerioTooth> teeth, CancellationToken ct)
    {
        var others = await db.PerioExams.AsNoTracking()
            .Where(e => e.PatientId == exam.PatientId && e.SeriesId != exam.SeriesId
                && e.State == ChartState.Finalized && e.ExamDate <= exam.ExamDate)
            .ToListAsync(ct);
        var previous = others
            .GroupBy(e => e.SeriesId)
            .Select(g => g.MaxBy(e => e.Revision)!)
            .Where(e => e.ExamDate < exam.ExamDate || e.SeriesId.CompareTo(exam.SeriesId) < 0)
            .OrderByDescending(e => e.ExamDate).ThenByDescending(e => e.SeriesId)
            .FirstOrDefault();
        if (previous is null) return null;

        var before = previous.Teeth;
        var c = PerioCalculator.Compare(before, teeth);
        return new PerioComparisonDto(
            previous.Id, previous.ExamDate, Map(PerioCalculator.Totals(before)), c.ComparedSites, c.ImprovedSites, c.WorsenedSites,
            c.Changes.Select(x => new PerioSiteChangeDto(x.Tooth, x.Site, x.Delta)).ToList());
    }

    private static IReadOnlyList<PerioTooth> Teeth(PerioExamInput input) =>
        (input.Teeth ?? []).Select(t => new PerioTooth(t.Tooth, t.Missing, t.Implant, t.Mobility, t.Furcation,
            (t.Sites ?? []).Select(s => new PerioSite(s.Depth, s.Recession, s.Bleeding, s.Plaque, s.Suppuration)).ToList())).ToList();

    private static PerioTotalsDto Map(PerioTotals t) => new(
        t.TeethPresent, t.SitesProbed, t.BleedingSites, t.PlaqueSites, t.SuppurationSites, t.BleedingPercent, t.PlaquePercent,
        t.MeanDepth, t.MeanAttachmentLevel, t.SitesDepth4, t.SitesDepth6);
}
