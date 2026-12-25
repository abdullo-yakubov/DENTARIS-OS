namespace Dentalis.Application.Scheduling;

/// <summary>Conversions between clinic wall-clock time and UTC instants, safe around daylight-saving changes.</summary>
public static class ClinicTime
{
    /// <summary>
    /// A wall-clock time skipped by the clocks moves forward to the first existing one. A repeated time resolves to its
    /// first occurrence, or to the second when <paramref name="latest"/> is set (use it for the end of a period).
    /// </summary>
    public static DateTimeOffset ToUtc(DateOnly date, TimeOnly time, TimeZoneInfo zone, bool latest = false)
    {
        var local = date.ToDateTime(time, DateTimeKind.Unspecified);
        while (zone.IsInvalidTime(local)) local = local.AddMinutes(15);
        TimeSpan offset;
        if (zone.IsAmbiguousTime(local))
        {
            var offsets = zone.GetAmbiguousTimeOffsets(local);
            offset = latest ? offsets.Min() : offsets.Max();
        }
        else offset = zone.GetUtcOffset(local);
        return new DateTimeOffset(local, offset).ToUniversalTime();
    }

    public static DateOnly LocalDate(DateTimeOffset instant, TimeZoneInfo zone) =>
        DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(instant, zone).DateTime);

    /// <summary>The whole calendar day, from local midnight to the next local midnight.</summary>
    public static Interval CalendarDay(DateOnly date, TimeZoneInfo zone) =>
        new(ToUtc(date, TimeOnly.MinValue, zone), ToUtc(date.AddDays(1), TimeOnly.MinValue, zone));

    /// <summary>Working hours of the day. An empty interval when the configured end is not after the start.</summary>
    public static Interval WorkingHours(DateOnly date, TimeOnly start, TimeOnly end, TimeZoneInfo zone)
    {
        var from = ToUtc(date, start, zone);
        var to = ToUtc(date, end, zone, latest: true);
        return new Interval(from, to > from ? to : from);
    }
}
