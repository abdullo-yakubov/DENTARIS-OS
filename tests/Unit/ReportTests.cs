using System.IO.Compression;
using Dentalis.Application.Export;
using Dentalis.Application.Reports;
using Dentalis.Application.Scheduling;

namespace Dentalis.UnitTests;

public class ReportTests
{
    private static DateTimeOffset Utc(int day, int hour, int minute = 0) => new(2026, 3, day, hour, minute, 0, TimeSpan.Zero);

    [Theory]
    [InlineData(-1, AgeBucket.Current)]
    [InlineData(0, AgeBucket.Current)]
    [InlineData(1, AgeBucket.Days1To30)]
    [InlineData(30, AgeBucket.Days1To30)]
    [InlineData(31, AgeBucket.Days31To60)]
    [InlineData(60, AgeBucket.Days31To60)]
    [InlineData(61, AgeBucket.Days61To90)]
    [InlineData(90, AgeBucket.Days61To90)]
    [InlineData(91, AgeBucket.Over90)]
    public void Bucket_edges(int days, AgeBucket expected) => Assert.Equal(expected, ReportMath.Bucket(days));

    [Fact]
    public void Ageing_groups_open_balances_per_patient()
    {
        var a = Guid.NewGuid();
        var b = Guid.NewGuid();
        var asOf = new DateOnly(2026, 3, 31);

        var result = ReportMath.Age(
        [
            (a, asOf, 10m), (a, asOf.AddDays(-30), 20m), (a, asOf.AddDays(-30), 5.50m),
            (b, asOf.AddDays(-91), 40m), (b, asOf, 0m),
        ], asOf);

        Assert.Equal(new[] { 10m, 25.50m, 0m, 0m, 0m }, result[a]);
        Assert.Equal(new[] { 0m, 0m, 0m, 0m, 40m }, result[b]);
    }

    [Fact]
    public void Previous_period_has_the_same_length_and_ends_the_day_before()
    {
        var march = new ReportPeriod(new DateOnly(2026, 3, 1), new DateOnly(2026, 3, 31));
        var previous = march.Previous();

        Assert.Equal(31, march.Days);
        Assert.Equal(new DateOnly(2026, 1, 29), previous.From);
        Assert.Equal(new DateOnly(2026, 2, 28), previous.To);
    }

    [Fact]
    public void Period_window_covers_whole_local_days()
    {
        var zone = TimeZoneInfo.FindSystemTimeZoneById("Asia/Dushanbe");
        var window = new ReportPeriod(new DateOnly(2026, 3, 10), new DateOnly(2026, 3, 10)).Window(zone);

        Assert.Equal(Utc(9, 19), window.Start);
        Assert.Equal(Utc(10, 19), window.End);
    }

    [Theory]
    [InlineData(150, 100, 50)]
    [InlineData(20, 30, -33.3)]
    [InlineData(-5, -10, 50)]
    public void Change_is_relative_to_the_previous_value(double current, double previous, double expected) =>
        Assert.Equal((decimal)expected, ReportMath.ChangePercent((decimal)current, (decimal)previous));

    [Fact]
    public void Change_and_share_are_undefined_or_zero_without_a_base()
    {
        Assert.Null(ReportMath.ChangePercent(5m, 0m));
        Assert.Equal(0, ReportMath.Share(3, 0));
        Assert.Equal(33, ReportMath.Share(1, 3));
    }

    [Fact]
    public void Utilisation_counts_overlaps_once_and_ignores_time_outside_working_hours()
    {
        Interval[] days = [new(Utc(2, 9), Utc(2, 18)), new(Utc(3, 9), Utc(3, 18))];
        Interval[] visits = [new(Utc(2, 8), Utc(2, 10)), new(Utc(2, 9, 30), Utc(2, 11)), new(Utc(4, 9), Utc(4, 10))];

        var (booked, capacity) = ReportMath.Utilisation(visits, days);

        Assert.Equal(120, booked);
        Assert.Equal(1080, capacity);
    }

    [Fact]
    public void Retention_dates()
    {
        Assert.Equal(new DateOnly(2026, 2, 28), ReportMath.RecallCutoff(new DateOnly(2026, 8, 31), 6));
        Assert.Equal(0, ReportMath.MonthsBetween(new DateOnly(2026, 1, 15), new DateOnly(2026, 2, 14)));
        Assert.Equal(1, ReportMath.MonthsBetween(new DateOnly(2026, 1, 15), new DateOnly(2026, 2, 15)));
        Assert.Equal(1, ReportMath.MonthsBetween(new DateOnly(2026, 1, 31), new DateOnly(2026, 2, 28)));
        Assert.Equal(0, ReportMath.MonthsBetween(new DateOnly(2026, 2, 1), new DateOnly(2026, 1, 1)));
    }

    [Fact]
    public void Buckets_include_empty_ones_and_weeks_start_on_monday()
    {
        var period = new ReportPeriod(new DateOnly(2026, 12, 1), new DateOnly(2026, 12, 15));

        Assert.Equal(new[] { new DateOnly(2026, 11, 30), new DateOnly(2026, 12, 7), new DateOnly(2026, 12, 14) }, ReportMath.Buckets(period, "week"));
        Assert.Equal(new[] { new DateOnly(2026, 12, 1) }, ReportMath.Buckets(period, "month"));
        Assert.Equal(15, ReportMath.Buckets(period, "day").Count());
    }

    [Fact]
    public void Workbook_keeps_formula_like_text_as_text_and_types_money_and_dates()
    {
        var bytes = new XlsxWriter()
            .AddSheet("S", [["=1+1", "+2", "-3", "@x", new XlsxMoney(12.50m), new DateOnly(2026, 1, 1)]])
            .ToArray();

        using var zip = new ZipArchive(new MemoryStream(bytes));
        using var reader = new StreamReader(zip.GetEntry("xl/worksheets/sheet1.xml")!.Open());
        var xml = reader.ReadToEnd();

        Assert.DoesNotContain("<f>", xml);
        Assert.Equal(4, xml.Split("s=\"4\" t=\"inlineStr\"").Length - 1);
        Assert.Contains("<c r=\"E1\" s=\"1\"><v>12.50</v></c>", xml);
        Assert.Contains("<c r=\"F1\" s=\"2\"><v>46023</v></c>", xml);
    }
}
