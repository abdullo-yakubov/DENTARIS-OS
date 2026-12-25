namespace Dentalis.Application.Scheduling;

public sealed record SlotDentist(Guid Id, string Name, IReadOnlyList<Interval> Busy);

/// <param name="Days">Working hours of every searched day.</param>
/// <param name="ChairBusy">Occupation of the requested chair; empty when no chair is requested.</param>
public sealed record SlotSearch(int DurationMinutes, int SlotMinutes, DateTimeOffset Now, int Limit,
    IReadOnlyList<Interval> Days, IReadOnlyList<SlotDentist> Dentists, IReadOnlyList<Interval> ChairBusy);

public sealed record Slot(Guid DentistId, string DentistName, DateTimeOffset StartsAt, DateTimeOffset EndsAt, int Score, IReadOnlyList<string> Reasons);

/// <summary>Deterministic free-slot search: gaps in working hours, preferring slots that leave no unusable holes.</summary>
public static class SlotFinder
{
    public const string Adjacent = "adjacent";
    public const string Soonest = "soonest";
    public const string FillsGap = "fills_gap";
    public const string LowLoad = "low_load";

    public const int AdjacentWeight = 100;
    public const int FillsGapWeight = 50;
    public const int SoonestWeight = 20;
    public const int LowLoadWeight = 10;
    /// <summary>A dentist booked at most this share of the day counts as lightly loaded.</summary>
    public const int LowLoadPercent = 40;

    private sealed record Candidate(SlotDentist Dentist, DateTimeOffset Start, DateTimeOffset End, bool TouchesBefore, bool TouchesAfter, bool LightDay);

    public static IReadOnlyList<Slot> Find(SlotSearch s)
    {
        if (s.DurationMinutes <= 0 || s.Limit <= 0) return [];
        var duration = TimeSpan.FromMinutes(s.DurationMinutes);
        var step = TimeSpan.FromMinutes(s.SlotMinutes > 0 ? s.SlotMinutes : 30);
        var candidates = new List<Candidate>();
        foreach (var day in s.Days)
            foreach (var dentist in s.Dentists)
            {
                var light = Intervals.Percent(Intervals.BookedMinutes(dentist.Busy, day), day.Minutes) <= LowLoadPercent;
                var busy = Intervals.Merge(dentist.Busy.Concat(s.ChairBusy));
                var ends = busy.Select(b => b.End).ToHashSet();
                var starts = busy.Select(b => b.Start).ToHashSet();
                foreach (var gap in Gaps(busy, day))
                    foreach (var start in Starts(gap, day, duration, step, s.Now))
                        candidates.Add(new Candidate(dentist, start, start + duration, ends.Contains(start), starts.Contains(start + duration), light));
            }
        if (candidates.Count == 0) return [];

        var soonest = candidates.Min(c => c.Start);
        return candidates.Select(c => ToSlot(c, soonest))
            .OrderByDescending(x => x.Score).ThenBy(x => x.StartsAt)
            .ThenBy(x => x.DentistName, StringComparer.Ordinal).ThenBy(x => x.DentistId)
            .Take(s.Limit).ToList();
    }

    private static Slot ToSlot(Candidate c, DateTimeOffset soonest)
    {
        var score = 0;
        var reasons = new List<string>(4);
        void Add(string reason, int weight) { reasons.Add(reason); score += weight; }
        if (c.TouchesBefore || c.TouchesAfter) Add(Adjacent, AdjacentWeight);
        if (c.TouchesBefore && c.TouchesAfter) Add(FillsGap, FillsGapWeight);
        if (c.Start == soonest) Add(Soonest, SoonestWeight);
        if (c.LightDay) Add(LowLoad, LowLoadWeight);
        return new Slot(c.Dentist.Id, c.Dentist.Name, c.Start, c.End, score, reasons);
    }

    private static IEnumerable<Interval> Gaps(List<Interval> busy, Interval day)
    {
        var cursor = day.Start;
        foreach (var b in busy)
        {
            if (b.End <= day.Start || b.Start >= day.End) continue;
            if (b.Start > cursor) yield return new Interval(cursor, b.Start);
            if (b.End > cursor) cursor = b.End;
        }
        if (day.End > cursor) yield return new Interval(cursor, day.End);
    }

    /// <summary>Grid times of the day, plus the positions that touch the neighbouring visits. Never before now.</summary>
    private static SortedSet<DateTimeOffset> Starts(Interval gap, Interval day, TimeSpan duration, TimeSpan step, DateTimeOffset now)
    {
        var result = new SortedSet<DateTimeOffset>();
        var last = gap.End - duration;
        var first = gap.Start > now ? gap.Start : now;
        if (first > last) return result;
        var steps = ((first - day.Start).Ticks + step.Ticks - 1) / step.Ticks;
        for (var t = day.Start + TimeSpan.FromTicks(steps * step.Ticks); t <= last; t += step) result.Add(t);
        if (gap.Start >= now) result.Add(gap.Start);
        if (gap.End < day.End && last >= now) result.Add(last);
        return result;
    }
}

/// <summary>Who can be booked as a dentist. The one definition; other callers should use it.</summary>
public static class DentistRule
{
    public static bool IsBookable(Dentalis.Application.Abstractions.UserRecord u) =>
        u.IsActive && u.Roles.Any(r => r is Dentalis.Domain.Security.RoleNames.Dentist or Dentalis.Domain.Security.RoleNames.Owner);
}
