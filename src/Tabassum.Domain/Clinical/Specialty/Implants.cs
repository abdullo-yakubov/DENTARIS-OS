using Tabassum.Domain.Common;

namespace Tabassum.Domain.Clinical.Specialty;

public enum ImplantStage { Planned, Placed, Healing, Restored, Failed, Removed }

public static class ImplantStages
{
    /// <summary>Stages that may follow <paramref name="from"/>. Removed also closes a plan that was never carried out.</summary>
    public static IReadOnlyList<ImplantStage> Next(ImplantStage from) => from switch
    {
        ImplantStage.Planned => [ImplantStage.Placed, ImplantStage.Removed],
        ImplantStage.Placed => [ImplantStage.Healing, ImplantStage.Failed, ImplantStage.Removed],
        ImplantStage.Healing => [ImplantStage.Restored, ImplantStage.Failed, ImplantStage.Removed],
        ImplantStage.Restored => [ImplantStage.Failed, ImplantStage.Removed],
        ImplantStage.Failed => [ImplantStage.Removed],
        _ => [],
    };

    /// <summary>A stability reading needs a fixture in the bone.</summary>
    public static bool AcceptsIsq(ImplantStage stage) =>
        stage is ImplantStage.Placed or ImplantStage.Healing or ImplantStage.Restored;

    /// <summary>A tooth position is free again once its implant failed or was removed.</summary>
    public static bool Occupies(ImplantStage stage) => stage is not (ImplantStage.Failed or ImplantStage.Removed);
}

public sealed record ImplantData(
    string System, decimal? Diameter, decimal? Length, string? LotNumber, decimal? InsertionTorque, string? Notes);

public sealed class ImplantRecord : ChartRecord
{
    private ImplantRecord() { }

    public int Tooth { get; private set; }
    public string System { get; private set; } = "";
    public decimal? Diameter { get; private set; }
    public decimal? Length { get; private set; }
    public string? LotNumber { get; private set; }
    public decimal? InsertionTorque { get; private set; }
    public string? Notes { get; private set; }

    public static ImplantRecord Create(Guid patientId, Guid authorId, int tooth, ImplantData data)
    {
        if (!Fdi.IsValid(tooth) || Fdi.DentitionOf(tooth) != Dentition.Permanent)
            throw new ArgumentException("Unknown permanent tooth number.", "tooth");
        var record = new ImplantRecord { Tooth = tooth };
        record.Start(patientId, authorId);
        record.Update(data);
        return record;
    }

    public ImplantRecord Correct(Guid authorId, string reason)
    {
        var next = new ImplantRecord
        {
            Tooth = Tooth, System = System, Diameter = Diameter, Length = Length, LotNumber = LotNumber,
            InsertionTorque = InsertionTorque, Notes = Notes,
        };
        next.Continue(this, authorId, reason);
        return next;
    }

    public void Update(ImplantData data)
    {
        EnsureDraft();
        var system = ChartInput.RequiredText(data.System, 200, "system");
        ChartInput.Range(data.Diameter, 1.5m, 10m, "diameter");
        ChartInput.Range(data.Length, 3m, 60m, "length");
        ChartInput.Range(data.InsertionTorque, 0m, 100m, "insertionTorque");
        var lot = ChartInput.Text(data.LotNumber, 100, "lotNumber");
        var notes = ChartInput.Text(data.Notes, 2000, "notes");

        System = system;
        Diameter = data.Diameter;
        Length = data.Length;
        LotNumber = lot;
        InsertionTorque = data.InsertionTorque;
        Notes = notes;
    }
}

/// <summary>
/// Append-only history of one implant series: a stage change or a stability (ISQ) reading. It belongs to the series, so a
/// corrected fixture record keeps its history.
/// </summary>
public sealed class ImplantEvent : Entity, ITenantOwned
{
    private ImplantEvent() { }

    public Guid OrganizationId { get; set; }
    public Guid PatientId { get; private set; }
    public Guid SeriesId { get; private set; }
    /// <summary>Position in the series. Unique, so two concurrent appends cannot both succeed.</summary>
    public int Sequence { get; private set; }
    /// <summary>Set for a stage change.</summary>
    public ImplantStage? Stage { get; private set; }
    /// <summary>Set for a stability reading.</summary>
    public int? Isq { get; private set; }
    public DateOnly OccurredOn { get; private set; }
    public string? Note { get; private set; }
    public Guid AuthorId { get; private set; }

    public static ImplantEvent Planned(ImplantRecord implant, DateOnly date, Guid authorId) => new()
    {
        PatientId = implant.PatientId, SeriesId = implant.SeriesId, Sequence = 1,
        Stage = ImplantStage.Planned, OccurredOn = date, AuthorId = authorId,
    };

    /// <summary>The next event after <paramref name="history"/>, which must be the whole history of the series.</summary>
    public static ImplantEvent Append(IReadOnlyList<ImplantEvent> history, ImplantStage? stage, int? isq, DateOnly date, string? note, Guid authorId)
    {
        var ordered = history.OrderBy(e => e.Sequence).ToList();
        var current = CurrentStage(ordered);
        if ((stage is null) == (isq is null)) throw new ArgumentException("Give either a stage or an ISQ reading.", "stage");
        if (stage is { } next && !ImplantStages.Next(current).Contains(next))
            throw new InvalidOperationException($"An implant cannot move from {current} to {next}.");
        if (isq is { } reading)
        {
            if (reading is < 1 or > 100) throw new ArgumentException("ISQ is between 1 and 100.", "isq");
            if (!ImplantStages.AcceptsIsq(current))
                throw new InvalidOperationException("A stability reading needs a placed implant.");
        }
        var lastStage = ordered.Last(e => e.Stage is not null);
        if (date < lastStage.OccurredOn)
            throw new ArgumentException("The date is earlier than the current stage.", "date");

        var last = ordered[^1];
        return new ImplantEvent
        {
            PatientId = last.PatientId, SeriesId = last.SeriesId, Sequence = last.Sequence + 1,
            Stage = stage, Isq = isq, OccurredOn = date, Note = ChartInput.Text(note, 500, "note"), AuthorId = authorId,
        };
    }

    public static ImplantStage CurrentStage(IEnumerable<ImplantEvent> history) =>
        history.Where(e => e.Stage is not null).OrderBy(e => e.Sequence).Last().Stage!.Value;
}
