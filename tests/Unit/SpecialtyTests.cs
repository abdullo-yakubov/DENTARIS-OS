using Dentalis.Application.Clinical;
using Dentalis.Domain.Clinical.Specialty;

namespace Dentalis.UnitTests;

public class SpecialtyTests
{
    private static readonly Guid Patient = Guid.CreateVersion7();
    private static readonly Guid Author = Guid.CreateVersion7();
    private static readonly DateOnly Day = new(2026, 3, 10);
    private static readonly DateTimeOffset Now = new(2026, 3, 10, 9, 0, 0, TimeSpan.Zero);

    private static PerioSite Site(int? depth = null, int? recession = null, bool bleeding = false, bool plaque = false, bool pus = false) =>
        new(depth, recession, bleeding, plaque, pus);

    private static PerioTooth Tooth(int number, params PerioSite[] sites) =>
        new(number, false, false, null, null, Enumerable.Range(0, 6).Select(i => i < sites.Length ? sites[i] : Site()).ToList());

    [Fact]
    public void Attachment_level_is_depth_plus_recession_with_coronal_margin_negative()
    {
        Assert.Equal(5, PerioCalculator.AttachmentLevel(Site(3, 2)));
        Assert.Equal(2, PerioCalculator.AttachmentLevel(Site(4, -2)));
        Assert.Null(PerioCalculator.AttachmentLevel(Site(4)));
        Assert.Null(PerioCalculator.AttachmentLevel(Site(null, 2)));
    }

    [Fact]
    public void Totals_use_probed_sites_of_present_teeth_only()
    {
        var teeth = new List<PerioTooth>
        {
            Tooth(16, Site(4, 1, bleeding: true), Site(6, 0, plaque: true), Site(2, 0, pus: true), Site(null, null, bleeding: true)),
            new(17, true, false, null, null, Enumerable.Range(0, 6).Select(_ => Site()).ToList()),
        };

        var t = PerioCalculator.Totals(teeth);

        Assert.Equal(1, t.TeethPresent);
        Assert.Equal(3, t.SitesProbed);
        Assert.Equal(1, t.BleedingSites);
        Assert.Equal(33.3m, t.BleedingPercent);
        Assert.Equal(33.3m, t.PlaquePercent);
        Assert.Equal(1, t.SuppurationSites);
        Assert.Equal(4.0m, t.MeanDepth);
        Assert.Equal(4.3m, t.MeanAttachmentLevel);
        Assert.Equal(2, t.SitesDepth4);
        Assert.Equal(1, t.SitesDepth6);
    }

    [Fact]
    public void Totals_of_an_empty_chart_have_no_percentages()
    {
        var t = PerioCalculator.Totals([]);
        Assert.Equal(0, t.SitesProbed);
        Assert.Null(t.BleedingPercent);
        Assert.Null(t.MeanDepth);
        Assert.Null(t.MeanAttachmentLevel);
    }

    [Fact]
    public void Comparison_counts_shallower_and_deeper_sites_probed_both_times()
    {
        var before = new List<PerioTooth> { Tooth(11, Site(5), Site(3), Site(2), Site(4)) };
        var after = new List<PerioTooth> { Tooth(11, Site(3), Site(4), Site(2)), Tooth(12, Site(7)) };

        var c = PerioCalculator.Compare(before, after);

        Assert.Equal(3, c.ComparedSites);
        Assert.Equal(1, c.ImprovedSites);
        Assert.Equal(1, c.WorsenedSites);
        Assert.Equal([new PerioSiteChange(11, 0, -2), new PerioSiteChange(11, 1, 1)], c.Changes);
    }

    [Theory]
    [InlineData(16, 0)]
    [InlineData(-1, 16)]
    public void Depth_and_recession_are_bounded(int depth, int recession)
    {
        Assert.Throws<ArgumentException>(() => PerioExam.Create(Patient, Author, Day, null, [Tooth(11, Site(depth, recession))]));
    }

    [Fact]
    public void Furcation_and_missing_teeth_are_validated()
    {
        var single = Tooth(11) with { Furcation = 1 };
        var missing = Tooth(16, Site(3)) with { Missing = true };
        Assert.Throws<ArgumentException>(() => PerioExam.Create(Patient, Author, Day, null, [single]));
        Assert.Throws<ArgumentException>(() => PerioExam.Create(Patient, Author, Day, null, [missing]));
        Assert.Throws<ArgumentException>(() => PerioExam.Create(Patient, Author, Day, null, [Tooth(11), Tooth(11)]));
        Assert.Throws<ArgumentException>(() => PerioExam.Create(Patient, Author, Day, null, [Tooth(55)]));
        PerioExam.Create(Patient, Author, Day, null, [Tooth(14) with { Furcation = 2 }]);
    }

    [Fact]
    public void Finalized_exam_cannot_change_and_correction_is_a_new_revision_with_a_reason()
    {
        var exam = PerioExam.Create(Patient, Author, Day, "first", [Tooth(11, Site(3, 0))]);
        Assert.Throws<InvalidOperationException>(() => exam.Correct(Author, "too early"));
        exam.Lock(Author, Now);

        Assert.Throws<InvalidOperationException>(() => exam.Update(Day, "changed", []));
        Assert.Throws<InvalidOperationException>(() => exam.Lock(Author, Now));
        Assert.Throws<ArgumentException>(() => exam.Correct(Author, " "));

        var next = exam.Correct(Author, "Wrong site entered");
        Assert.Equal(ChartState.Draft, next.State);
        Assert.Equal(exam.SeriesId, next.SeriesId);
        Assert.Equal(exam.Id, next.PreviousVersionId);
        Assert.Equal(2, next.Revision);
        Assert.Equal("Wrong site entered", next.CorrectionReason);
        Assert.Equal(exam.TeethJson, next.TeethJson);
    }

    [Fact]
    public void Exam_without_probing_cannot_be_finalized()
    {
        var exam = PerioExam.Create(Patient, Author, Day, null, [Tooth(11)]);
        Assert.Throws<InvalidOperationException>(() => exam.Lock(Author, Now));
    }

    [Fact]
    public void Implant_stages_follow_the_allowed_path()
    {
        var implant = ImplantRecord.Create(Patient, Author, 36, new ImplantData("Test system", 4.1m, 10m, "LOT-1", 35m, null));
        var history = new List<ImplantEvent> { ImplantEvent.Planned(implant, Day, Author) };
        void Add(ImplantStage? stage, int? isq, DateOnly date) => history.Add(ImplantEvent.Append(history, stage, isq, date, null, Author));

        Assert.Throws<InvalidOperationException>(() => Add(ImplantStage.Restored, null, Day));
        Assert.Throws<InvalidOperationException>(() => Add(null, 70, Day));
        Add(ImplantStage.Placed, null, Day.AddDays(1));
        Add(null, 68, Day.AddDays(1));
        Assert.Throws<ArgumentException>(() => Add(ImplantStage.Healing, null, Day));
        Assert.Throws<ArgumentException>(() => Add(null, 101, Day.AddDays(2)));
        Assert.Throws<ArgumentException>(() => Add(ImplantStage.Healing, 60, Day.AddDays(2)));
        Add(ImplantStage.Healing, null, Day.AddDays(2));
        Add(ImplantStage.Restored, null, Day.AddDays(90));
        Add(ImplantStage.Failed, null, Day.AddDays(200));
        Add(ImplantStage.Removed, null, Day.AddDays(201));

        Assert.Equal(ImplantStage.Removed, ImplantEvent.CurrentStage(history));
        Assert.Empty(ImplantStages.Next(ImplantStage.Removed));
        Assert.Equal(Enumerable.Range(1, history.Count), history.Select(e => e.Sequence));
    }

    [Fact]
    public void Endo_canals_accept_iso_sizes_and_unique_names_only()
    {
        static EndoData Data(params EndoCanal[] canals) => new([], [], false, null, canals, []);
        static EndoCanal Canal(string name, int? file = 25) => new(name, 20.5m, "cusp", file, 0.06m, "lateral", null, "shaped");

        var record = EndoRecord.Create(Patient, Author, 16, Data(Canal("MB"), Canal("MB2"), Canal("P", 40)));
        Assert.Equal(3, record.Data.Canals.Count);
        Assert.Throws<ArgumentException>(() => record.Update(Data(Canal("MB"), Canal("mb"))));
        Assert.Throws<ArgumentException>(() => record.Update(Data(Canal("D", 26))));
        Assert.Throws<ArgumentException>(() => record.Update(Data(Canal("D") with { Status = "healed" })));
        Assert.Equal(3, record.Data.Canals.Count);
    }

    [Fact]
    public void Ortho_end_cannot_precede_start_and_a_visit_needs_content()
    {
        var data = new OrthoData("I", "II_1", 4m, 3m, 2m, -1m, "Braces", Day, Day.AddDays(500), null);
        var record = OrthoRecord.Create(Patient, Author, data);
        Assert.Throws<ArgumentException>(() => record.Update(data with { PlannedEndDate = Day.AddDays(-1) }));
        Assert.Throws<ArgumentException>(() => record.Update(data with { AngleRight = "IV" }));
        Assert.Throws<ArgumentException>(() => OrthoVisit.Create(record, Day, " ", null, null, Author));
        Assert.Equal(record.SeriesId, OrthoVisit.Create(record, Day, "0.014 NiTi", null, null, Author).SeriesId);
    }
}
