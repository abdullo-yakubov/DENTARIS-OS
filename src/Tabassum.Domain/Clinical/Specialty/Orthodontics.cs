using Tabassum.Domain.Common;

namespace Tabassum.Domain.Clinical.Specialty;

public sealed record OrthoData(
    string? AngleRight, string? AngleLeft, decimal? Overjet, decimal? Overbite, decimal? CrowdingUpper, decimal? CrowdingLower,
    string? Appliance, DateOnly? StartDate, DateOnly? PlannedEndDate, string? Notes);

public sealed class OrthoRecord : ChartRecord
{
    public static readonly IReadOnlyList<string> AngleClasses = ["I", "II_1", "II_2", "III"];

    private OrthoRecord() { }

    public string? AngleRight { get; private set; }
    public string? AngleLeft { get; private set; }
    public decimal? Overjet { get; private set; }
    public decimal? Overbite { get; private set; }
    /// <summary>Millimetres; negative means spacing.</summary>
    public decimal? CrowdingUpper { get; private set; }
    public decimal? CrowdingLower { get; private set; }
    public string? Appliance { get; private set; }
    public DateOnly? StartDate { get; private set; }
    public DateOnly? PlannedEndDate { get; private set; }
    public string? Notes { get; private set; }

    public static OrthoRecord Create(Guid patientId, Guid authorId, OrthoData data)
    {
        var record = new OrthoRecord();
        record.Start(patientId, authorId);
        record.Update(data);
        return record;
    }

    public OrthoRecord Correct(Guid authorId, string reason)
    {
        var next = new OrthoRecord
        {
            AngleRight = AngleRight, AngleLeft = AngleLeft, Overjet = Overjet, Overbite = Overbite,
            CrowdingUpper = CrowdingUpper, CrowdingLower = CrowdingLower, Appliance = Appliance,
            StartDate = StartDate, PlannedEndDate = PlannedEndDate, Notes = Notes,
        };
        next.Continue(this, authorId, reason);
        return next;
    }

    public void Update(OrthoData data)
    {
        EnsureDraft();
        var right = Angle(data.AngleRight, "angleRight");
        var left = Angle(data.AngleLeft, "angleLeft");
        ChartInput.Range(data.Overjet, -20m, 20m, "overjet");
        ChartInput.Range(data.Overbite, -15m, 15m, "overbite");
        ChartInput.Range(data.CrowdingUpper, -30m, 30m, "crowdingUpper");
        ChartInput.Range(data.CrowdingLower, -30m, 30m, "crowdingLower");
        if (data is { StartDate: { } start, PlannedEndDate: { } end } && end < start)
            throw new ArgumentException("The planned end is before the start.", "plannedEndDate");
        var appliance = ChartInput.Text(data.Appliance, 200, "appliance");
        var notes = ChartInput.Text(data.Notes, 2000, "notes");

        AngleRight = right;
        AngleLeft = left;
        Overjet = data.Overjet;
        Overbite = data.Overbite;
        CrowdingUpper = data.CrowdingUpper;
        CrowdingLower = data.CrowdingLower;
        Appliance = appliance;
        StartDate = data.StartDate;
        PlannedEndDate = data.PlannedEndDate;
        Notes = notes;
    }

    private static string? Angle(string? value, string field) =>
        string.IsNullOrEmpty(value) ? null : ChartInput.Code(value, AngleClasses, field);
}

/// <summary>Append-only visit of one orthodontic treatment series.</summary>
public sealed class OrthoVisit : Entity, ITenantOwned
{
    private OrthoVisit() { }

    public Guid OrganizationId { get; set; }
    public Guid PatientId { get; private set; }
    public Guid SeriesId { get; private set; }
    public DateOnly VisitDate { get; private set; }
    public string? UpperWire { get; private set; }
    public string? LowerWire { get; private set; }
    public string? Notes { get; private set; }
    public Guid AuthorId { get; private set; }

    public static OrthoVisit Create(OrthoRecord record, DateOnly date, string? upperWire, string? lowerWire, string? notes, Guid authorId)
    {
        var upper = ChartInput.Text(upperWire, 100, "upperWire");
        var lower = ChartInput.Text(lowerWire, 100, "lowerWire");
        var text = ChartInput.Text(notes, 2000, "notes");
        if (upper is null && lower is null && text is null) throw new ArgumentException("Describe the visit.", "notes");
        return new OrthoVisit
        {
            PatientId = record.PatientId, SeriesId = record.SeriesId, VisitDate = date,
            UpperWire = upper, LowerWire = lower, Notes = text, AuthorId = authorId,
        };
    }
}
