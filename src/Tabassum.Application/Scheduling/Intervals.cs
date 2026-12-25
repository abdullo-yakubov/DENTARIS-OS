namespace Tabassum.Application.Scheduling;

/// <summary>Half-open time interval [Start, End).</summary>
public readonly record struct Interval(DateTimeOffset Start, DateTimeOffset End)
{
    public int Minutes => End > Start ? (int)(End - Start).TotalMinutes : 0;
}

public static class Intervals
{
    /// <summary>Sorted, non-overlapping union. Touching intervals are joined; empty ones are dropped.</summary>
    public static List<Interval> Merge(IEnumerable<Interval> intervals)
    {
        var result = new List<Interval>();
        foreach (var i in intervals.Where(x => x.End > x.Start).OrderBy(x => x.Start))
        {
            if (result.Count > 0 && i.Start <= result[^1].End)
            {
                if (i.End > result[^1].End) result[^1] = result[^1] with { End = i.End };
            }
            else result.Add(i);
        }
        return result;
    }

    /// <summary>Union of the intervals restricted to the window.</summary>
    public static List<Interval> Clip(IEnumerable<Interval> intervals, Interval window) =>
        Merge(intervals.Select(i => new Interval(
            i.Start > window.Start ? i.Start : window.Start,
            i.End < window.End ? i.End : window.End)));

    public static int BookedMinutes(IEnumerable<Interval> intervals, Interval window) => Clip(intervals, window).Sum(i => i.Minutes);

    public static int Percent(int booked, int capacity) =>
        capacity <= 0 ? 0 : Math.Clamp((int)Math.Round(100d * booked / capacity, MidpointRounding.AwayFromZero), 0, 100);
}
