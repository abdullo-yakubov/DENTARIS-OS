namespace Tabassum.Domain.Clinical.Specialty;

/// <summary>
/// One probing site. Recession is the position of the gingival margin relative to the cemento-enamel junction: positive
/// when apical to it, negative when coronal. Attachment level is therefore depth + recession.
/// </summary>
public sealed record PerioSite(int? Depth, int? Recession, bool Bleeding, bool Plaque, bool Suppuration);

/// <summary>Measurements of one tooth position. Sites are ordered MB, B, DB, ML, L, DL.</summary>
public sealed record PerioTooth(int Tooth, bool Missing, bool Implant, int? Mobility, int? Furcation, IReadOnlyList<PerioSite> Sites);

public sealed class PerioExam : ChartRecord
{
    public const int SitesPerTooth = 6;

    private PerioExam() { }

    public DateOnly ExamDate { get; private set; }
    public string? Notes { get; private set; }
    public string TeethJson { get; private set; } = "[]";

    public IReadOnlyList<PerioTooth> Teeth => ChartInput.Read<PerioTooth>(TeethJson);

    public static PerioExam Create(Guid patientId, Guid authorId, DateOnly examDate, string? notes, IReadOnlyList<PerioTooth> teeth)
    {
        var exam = new PerioExam();
        exam.Start(patientId, authorId);
        exam.Update(examDate, notes, teeth);
        return exam;
    }

    public PerioExam Correct(Guid authorId, string reason)
    {
        var next = new PerioExam { ExamDate = ExamDate, Notes = Notes, TeethJson = TeethJson };
        next.Continue(this, authorId, reason);
        return next;
    }

    public void Update(DateOnly examDate, string? notes, IReadOnlyList<PerioTooth> teeth)
    {
        EnsureDraft();
        Validate(teeth);
        var text = ChartInput.Text(notes, 2000, "notes");
        ExamDate = examDate;
        Notes = text;
        TeethJson = ChartInput.Write<PerioTooth>(teeth.OrderBy(t => t.Tooth).ToList());
    }

    protected override void EnsureComplete()
    {
        if (!Teeth.Any(t => t.Sites.Any(s => s.Depth is not null)))
            throw new InvalidOperationException("An examination without any probing depth cannot be finalized.");
    }

    /// <summary>Molars and upper first premolars of the permanent dentition can have a furcation.</summary>
    public static bool IsMultiRooted(int tooth) => tooth % 10 >= 6 || tooth is 14 or 24;

    private static void Validate(IReadOnlyList<PerioTooth> teeth)
    {
        if (teeth is null || teeth.Count > 32) throw new ArgumentException("At most 32 teeth.", "teeth");
        if (teeth.Any(t => t is null) || teeth.Select(t => t.Tooth).Distinct().Count() != teeth.Count)
            throw new ArgumentException("Each tooth may be listed once.", "teeth");

        foreach (var t in teeth)
        {
            var field = $"teeth.{t.Tooth}";
            if (!Fdi.IsValid(t.Tooth) || Fdi.DentitionOf(t.Tooth) != Dentition.Permanent)
                throw new ArgumentException("Unknown permanent tooth number.", field);
            if (t.Sites is null || t.Sites.Count != SitesPerTooth || t.Sites.Any(s => s is null))
                throw new ArgumentException("Exactly six sites are required.", field);
            foreach (var s in t.Sites)
            {
                ChartInput.Range(s.Depth, 0, 15, field);
                ChartInput.Range(s.Recession, -10, 15, field);
            }
            ChartInput.Range(t.Mobility, 0, 3, field);
            ChartInput.Range(t.Furcation, 0, 3, field);
            if (t.Furcation is not null && (t.Implant || !IsMultiRooted(t.Tooth)))
                throw new ArgumentException("Furcation applies only to multirooted natural teeth.", field);
            if (t.Missing && (t.Implant || t.Mobility is not null || t.Furcation is not null || t.Sites.Any(s =>
                    s.Depth is not null || s.Recession is not null || s.Bleeding || s.Plaque || s.Suppuration)))
                throw new ArgumentException("A missing tooth cannot have measurements.", field);
        }
    }
}
