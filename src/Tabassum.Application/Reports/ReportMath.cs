using Tabassum.Application.Scheduling;

namespace Tabassum.Application.Reports;

/// <summary>An inclusive range of clinic-local calendar days.</summary>
public readonly record struct ReportPeriod(DateOnly From, DateOnly To)
{
    public int Days => To.DayNumber - From.DayNumber + 1;

    /// <summary>The period of the same length that ends the day before this one starts.</summary>
    public ReportPeriod Previous() => new(From.AddDays(-Days), From.AddDays(-1));

    public bool Contains(DateOnly date) => date >= From && date <= To;

    /// <summary>UTC instants [start, end) covering the whole local days.</summary>
    public Interval Window(TimeZoneInfo zone) =>
        new(ClinicTime.CalendarDay(From, zone).Start, ClinicTime.CalendarDay(To, zone).End);
}

public enum AgeBucket { Current = 0, Days1To30 = 1, Days31To60 = 2, Days61To90 = 3, Over90 = 4 }

/// <summary>Pure calculations behind the reports.</summary>
public static class ReportMath
{
    public const int AgeBucketCount = 5;

    public static AgeBucket Bucket(int ageDays) => ageDays switch
    {
        <= 0 => AgeBucket.Current,
        <= 30 => AgeBucket.Days1To30,
        <= 60 => AgeBucket.Days31To60,
        <= 90 => AgeBucket.Days61To90,
        _ => AgeBucket.Over90,
    };

    /// <summary>Per patient: balance by age bucket. Age counts from the local issue date to <paramref name="asOf"/>.</summary>
    public static Dictionary<Guid, decimal[]> Age(IEnumerable<(Guid PatientId, DateOnly IssuedOn, decimal Balance)> invoices, DateOnly asOf)
    {
        var result = new Dictionary<Guid, decimal[]>();
        foreach (var (patient, issuedOn, balance) in invoices)
        {
            if (balance <= 0) continue;
            if (!result.TryGetValue(patient, out var buckets)) result[patient] = buckets = new decimal[AgeBucketCount];
            buckets[(int)Bucket(asOf.DayNumber - issuedOn.DayNumber)] += balance;
        }
        return result;
    }

    /// <summary>Change against the previous value in percent (one decimal); null when there is nothing to compare with.</summary>
    public static decimal? ChangePercent(decimal current, decimal previous) =>
        previous == 0 ? null : decimal.Round((current - previous) * 100m / Math.Abs(previous), 1, MidpointRounding.AwayFromZero);

    public static int Share(int part, int whole) =>
        whole <= 0 ? 0 : (int)Math.Round(100m * part / whole, MidpointRounding.AwayFromZero);

    public static int Share(decimal part, decimal whole) =>
        whole <= 0 ? 0 : (int)Math.Round(100m * part / whole, MidpointRounding.AwayFromZero);

    /// <summary>
    /// Booked and available minutes over the working hours of the given days. Overlapping visits count once
    /// and time outside working hours does not count.
    /// </summary>
    public static (int Booked, int Capacity) Utilisation(IEnumerable<Interval> visits, IReadOnlyCollection<Interval> workingDays)
    {
        var merged = Intervals.Merge(visits);
        var booked = 0;
        var capacity = 0;
        foreach (var day in workingDays)
        {
            capacity += day.Minutes;
            booked += Intervals.BookedMinutes(merged.Where(v => v.Start < day.End && v.End > day.Start), day);
        }
        return (booked, capacity);
    }

    /// <summary>Patients whose last completed visit is before this day are due for a recall.</summary>
    public static DateOnly RecallCutoff(DateOnly today, int months) => today.AddMonths(-months);

    /// <summary>Whole months between two dates.</summary>
    public static int MonthsBetween(DateOnly from, DateOnly to)
    {
        var months = (to.Year - from.Year) * 12 + to.Month - from.Month;
        if (to.Day < from.Day && to.Day != DateTime.DaysInMonth(to.Year, to.Month)) months--;
        return Math.Max(0, months);
    }

    /// <summary>First day of the day, week (Monday) or month that contains the date.</summary>
    public static DateOnly BucketStart(DateOnly date, string groupBy) => groupBy switch
    {
        "month" => new DateOnly(date.Year, date.Month, 1),
        "week" => date.AddDays(-(((int)date.DayOfWeek + 6) % 7)),
        _ => date,
    };

    /// <summary>All bucket starts of the period, so that empty days are shown rather than skipped.</summary>
    public static IEnumerable<DateOnly> Buckets(ReportPeriod period, string groupBy)
    {
        for (var at = BucketStart(period.From, groupBy); at <= period.To;
             at = groupBy switch { "month" => at.AddMonths(1), "week" => at.AddDays(7), _ => at.AddDays(1) })
            yield return at;
    }

    /// <summary>
    /// The UTC quarter hour used as a grouping key in SQL. Every time-zone offset is a multiple of 15 minutes,
    /// so converting a key to the local date is exact.
    /// </summary>
    public static DateTimeOffset Instant(int year, int month, int day, int hour, int quarter) =>
        new(year, month, day, hour, quarter * 15, 0, TimeSpan.Zero);
}
