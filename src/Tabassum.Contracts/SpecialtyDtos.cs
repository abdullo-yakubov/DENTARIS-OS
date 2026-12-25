namespace Tabassum.Contracts;

public sealed record SpecialtyMetaDto(
    Guid Id, Guid SeriesId, int Revision, Guid? PreviousVersionId, string State, string? AuthorName, DateTimeOffset CreatedAt,
    string? CorrectionReason, string? FinalizedByName, DateTimeOffset? FinalizedAt, uint Version);

public sealed record SpecialtyVersionRequest(uint Version);
public sealed record SpecialtyCorrectionRequest(string Reason);

// Periodontal

public sealed record PerioSiteDto(int? Depth, int? Recession, bool Bleeding, bool Plaque, bool Suppuration);

public sealed record PerioToothDto(int Tooth, bool Missing, bool Implant, int? Mobility, int? Furcation, IReadOnlyList<PerioSiteDto> Sites);

public sealed record PerioExamInput(DateOnly ExamDate, string? Notes, IReadOnlyList<PerioToothDto> Teeth);
public sealed record UpdatePerioExamRequest(PerioExamInput Data, uint Version);

public sealed record PerioTotalsDto(
    int TeethPresent, int SitesProbed, int BleedingSites, int PlaqueSites, int SuppurationSites,
    decimal? BleedingPercent, decimal? PlaquePercent, decimal? MeanDepth, decimal? MeanAttachmentLevel,
    int SitesDepth4, int SitesDepth6);

public sealed record PerioSiteChangeDto(int Tooth, int Site, int Delta);

public sealed record PerioComparisonDto(
    Guid PreviousExamId, DateOnly PreviousExamDate, PerioTotalsDto PreviousTotals,
    int ComparedSites, int ImprovedSites, int WorsenedSites, IReadOnlyList<PerioSiteChangeDto> Changes);

public sealed record PerioExamSummaryDto(SpecialtyMetaDto Meta, DateOnly ExamDate, PerioTotalsDto Totals);

public sealed record PerioExamDto(
    SpecialtyMetaDto Meta, DateOnly ExamDate, string? Notes, IReadOnlyList<PerioToothDto> Teeth,
    PerioTotalsDto Totals, PerioComparisonDto? Comparison);

// Endodontic

public sealed record EndoCanalDto(
    string Name, decimal? WorkingLength, string? ReferencePoint, int? MasterFile, decimal? Taper,
    string? Technique, string? Material, string Status);

public sealed record EndoSessionDto(DateOnly Date, string? Medicament, string? Notes);

public sealed record EndoInput(
    int Tooth, IReadOnlyList<string> Pulp, IReadOnlyList<string> Periapical, bool Completed, string? Notes,
    IReadOnlyList<EndoCanalDto> Canals, IReadOnlyList<EndoSessionDto> Sessions);

public sealed record UpdateEndoRequest(EndoInput Data, uint Version);

public sealed record EndoRecordDto(SpecialtyMetaDto Meta, EndoInput Data);

// Implant

public sealed record ImplantInput(
    int Tooth, string System, decimal? Diameter, decimal? Length, string? LotNumber, decimal? InsertionTorque, string? Notes);

public sealed record CreateImplantRequest(ImplantInput Data, DateOnly PlannedOn);
public sealed record UpdateImplantRequest(ImplantInput Data, uint Version);

/// <summary>Either Stage (planned, placed, healing, restored, failed, removed) or Isq is given.</summary>
public sealed record AddImplantEventRequest(string? Stage, int? Isq, DateOnly Date, string? Note);

public sealed record ImplantEventDto(Guid Id, string? Stage, int? Isq, DateOnly Date, string? Note, string? AuthorName, DateTimeOffset CreatedAt);

public sealed record ImplantRecordDto(
    SpecialtyMetaDto Meta, ImplantInput Data, string Stage, DateOnly? PlacementDate,
    IReadOnlyList<string> NextStages, bool AcceptsIsq, IReadOnlyList<ImplantEventDto> Events);

// Orthodontic

public sealed record OrthoInput(
    string? AngleRight, string? AngleLeft, decimal? Overjet, decimal? Overbite, decimal? CrowdingUpper, decimal? CrowdingLower,
    string? Appliance, DateOnly? StartDate, DateOnly? PlannedEndDate, string? Notes);

public sealed record UpdateOrthoRequest(OrthoInput Data, uint Version);

public sealed record AddOrthoVisitRequest(DateOnly Date, string? UpperWire, string? LowerWire, string? Notes);

public sealed record OrthoVisitDto(Guid Id, DateOnly Date, string? UpperWire, string? LowerWire, string? Notes, string? AuthorName, DateTimeOffset CreatedAt);

public sealed record OrthoRecordDto(SpecialtyMetaDto Meta, OrthoInput Data, IReadOnlyList<OrthoVisitDto> Visits);
