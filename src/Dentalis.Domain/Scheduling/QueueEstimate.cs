namespace Dentalis.Domain.Scheduling;

public sealed record QueueActiveVisit(Guid DentistId, DateTimeOffset StartedAt, int DurationMinutes);

public sealed record QueueEstimateInput(
    Guid Key, Guid DentistId, DateTimeOffset ScheduledStart, int DurationMinutes, DateTimeOffset ArrivedAt, int Number, DateTimeOffset? CalledAt);

public sealed record QueueEstimate(DateTimeOffset Start, int WaitMinutes, int DelayMinutes);

/// <summary>
/// When each arrived patient will probably be seen. Per dentist: the chair frees up when the visit in progress reaches its
/// planned length (a little later if it has already run over), called tickets go first, then the others by promised time.
/// Nobody is expected before their promised time. An estimate, not a promise.
/// </summary>
public static class QueueEstimator
{
    public const int OverrunMinutes = 5;
    public const int DelayedAfterMinutes = 15;
    public const int LateAfterMinutes = 30;

    public static IReadOnlyDictionary<Guid, QueueEstimate> Compute(
        DateTimeOffset now, IEnumerable<QueueActiveVisit> active, IEnumerable<QueueEstimateInput> waiting)
    {
        var freeAt = new Dictionary<Guid, DateTimeOffset>();
        foreach (var visit in active)
        {
            var end = visit.StartedAt.AddMinutes(visit.DurationMinutes);
            if (end <= now) end = now.AddMinutes(OverrunMinutes);
            if (!freeAt.TryGetValue(visit.DentistId, out var known) || end > known) freeAt[visit.DentistId] = end;
        }

        var result = new Dictionary<Guid, QueueEstimate>();
        var ordered = waiting
            .OrderBy(x => x.CalledAt is null ? 1 : 0).ThenBy(x => x.CalledAt)
            .ThenBy(x => x.ScheduledStart).ThenBy(x => x.ArrivedAt).ThenBy(x => x.Number);
        foreach (var item in ordered)
        {
            var start = freeAt.TryGetValue(item.DentistId, out var free) && free > now ? free : now;
            // A called patient is being invited now; the others wait for their promised time.
            if (item.CalledAt is null && item.ScheduledStart > start) start = item.ScheduledStart;
            freeAt[item.DentistId] = start.AddMinutes(item.DurationMinutes);
            result[item.Key] = new QueueEstimate(start, Ceiling(start - now), Ceiling(start - item.ScheduledStart));
        }
        return result;
    }

    /// <summary>"none", "delayed" or "late" by how far the expected start is behind the promised one.</summary>
    public static string Warning(int delayMinutes) =>
        delayMinutes >= LateAfterMinutes ? "late" : delayMinutes >= DelayedAfterMinutes ? "delayed" : "none";

    private static int Ceiling(TimeSpan span) => span <= TimeSpan.Zero ? 0 : (int)Math.Ceiling(span.TotalMinutes);
}
