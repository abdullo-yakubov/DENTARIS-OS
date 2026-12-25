namespace Tabassum.Domain.Clinical.Specialty;

public sealed record EndoCanal(
    string Name, decimal? WorkingLength, string? ReferencePoint, int? MasterFile, decimal? Taper,
    string? Technique, string? Material, string Status);

public sealed record EndoSession(DateOnly Date, string? Medicament, string? Notes);

/// <summary>Coded observations only. None of them is a diagnosis.</summary>
public static class EndoCodes
{
    public static readonly IReadOnlyList<string> CanalStatus = ["located", "negotiated", "shaped", "obturated", "not_negotiable"];
    public static readonly IReadOnlyList<string> Technique = ["lateral", "vertical", "single_cone", "carrier", "other"];
    public static readonly IReadOnlyList<string> Pulp =
        ["cold_normal", "cold_increased", "cold_lingering", "cold_none", "ept_response", "ept_none", "previously_treated"];
    public static readonly IReadOnlyList<string> Periapical =
        ["no_changes", "percussion_pain", "palpation_pain", "swelling", "sinus_tract", "widened_pdl", "radiolucency"];
    /// <summary>ISO 3630 instrument tip sizes.</summary>
    public static readonly IReadOnlyList<int> FileSizes = [6, 8, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 70, 80, 90, 100, 110, 120, 130, 140];
}

public sealed record EndoData(
    IReadOnlyList<string> Pulp, IReadOnlyList<string> Periapical, bool Completed, string? Notes,
    IReadOnlyList<EndoCanal> Canals, IReadOnlyList<EndoSession> Sessions);

public sealed class EndoRecord : ChartRecord
{
    private EndoRecord() { }

    public int Tooth { get; private set; }
    public string PulpJson { get; private set; } = "[]";
    public string PeriapicalJson { get; private set; } = "[]";
    public bool Completed { get; private set; }
    public string? Notes { get; private set; }
    public string CanalsJson { get; private set; } = "[]";
    public string SessionsJson { get; private set; } = "[]";

    public EndoData Data => new(
        ChartInput.Read<string>(PulpJson), ChartInput.Read<string>(PeriapicalJson), Completed, Notes,
        ChartInput.Read<EndoCanal>(CanalsJson), ChartInput.Read<EndoSession>(SessionsJson));

    public static EndoRecord Create(Guid patientId, Guid authorId, int tooth, EndoData data)
    {
        if (!Fdi.IsValid(tooth)) throw new ArgumentException("Unknown tooth number.", "tooth");
        var record = new EndoRecord { Tooth = tooth };
        record.Start(patientId, authorId);
        record.Update(data);
        return record;
    }

    public EndoRecord Correct(Guid authorId, string reason)
    {
        var next = new EndoRecord
        {
            Tooth = Tooth, PulpJson = PulpJson, PeriapicalJson = PeriapicalJson, Completed = Completed, Notes = Notes,
            CanalsJson = CanalsJson, SessionsJson = SessionsJson,
        };
        next.Continue(this, authorId, reason);
        return next;
    }

    public void Update(EndoData data)
    {
        EnsureDraft();
        if (data.Canals is null || data.Canals.Count > 8 || data.Canals.Any(c => c is null))
            throw new ArgumentException("At most 8 canals.", "canals");
        if (data.Sessions is null || data.Sessions.Count > 30 || data.Sessions.Any(s => s is null))
            throw new ArgumentException("At most 30 sessions.", "sessions");

        var canals = data.Canals.Select(Normalize).ToList();
        if (canals.Select(c => c.Name.ToUpperInvariant()).Distinct().Count() != canals.Count)
            throw new ArgumentException("Canal names must be unique.", "canals");
        var sessions = data.Sessions
            .Select(s => new EndoSession(s.Date, ChartInput.Text(s.Medicament, 200, "sessions"), ChartInput.Text(s.Notes, 1000, "sessions")))
            .OrderBy(s => s.Date).ToList();
        var pulp = Codes(data.Pulp, EndoCodes.Pulp, "pulp");
        var periapical = Codes(data.Periapical, EndoCodes.Periapical, "periapical");
        var notes = ChartInput.Text(data.Notes, 2000, "notes");

        PulpJson = ChartInput.Write<string>(pulp);
        PeriapicalJson = ChartInput.Write<string>(periapical);
        Completed = data.Completed;
        Notes = notes;
        CanalsJson = ChartInput.Write<EndoCanal>(canals);
        SessionsJson = ChartInput.Write<EndoSession>(sessions);
    }

    protected override void EnsureComplete()
    {
        var data = Data;
        if (data.Canals.Count == 0 && data.Sessions.Count == 0 && data.Pulp.Count == 0 && data.Periapical.Count == 0)
            throw new InvalidOperationException("An empty record cannot be finalized.");
    }

    private static List<string> Codes(IReadOnlyList<string>? values, IReadOnlyList<string> allowed, string field) =>
        (values ?? []).Select(v => ChartInput.Code(v, allowed, field)).Distinct().ToList();

    private static EndoCanal Normalize(EndoCanal c)
    {
        ChartInput.Range(c.WorkingLength, 1, 40, "canals.workingLength");
        ChartInput.Range(c.Taper, 0.01m, 0.12m, "canals.taper");
        if (c.MasterFile is { } size && !EndoCodes.FileSizes.Contains(size))
            throw new ArgumentException("Not an ISO file size.", "canals.masterFile");
        return new EndoCanal(
            ChartInput.RequiredText(c.Name, 20, "canals.name"),
            c.WorkingLength,
            ChartInput.Text(c.ReferencePoint, 100, "canals.referencePoint"),
            c.MasterFile,
            c.Taper,
            string.IsNullOrEmpty(c.Technique) ? null : ChartInput.Code(c.Technique, EndoCodes.Technique, "canals.technique"),
            ChartInput.Text(c.Material, 200, "canals.material"),
            ChartInput.Code(c.Status, EndoCodes.CanalStatus, "canals.status"));
    }
}
