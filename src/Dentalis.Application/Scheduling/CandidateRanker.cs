namespace Dentalis.Application.Scheduling;

public sealed record WaitlistCandidate(Guid Id, Guid PatientId, string PatientName, string? Phone, Guid? DentistId,
    DateOnly? PreferredFrom, DateOnly? PreferredTo, DateTimeOffset CreatedAt, string? Note);

public sealed record PlanCandidate(Guid PlanId, Guid PatientId, string PatientName, string? Phone, DateTimeOffset AcceptedAt, string? Note);

public sealed record RankedCandidate(string Source, Guid Id, Guid PatientId, string PatientName, string? Phone, int Score,
    IReadOnlyList<string> Reasons, string? Note);

/// <summary>
/// Who could take a free slot. Waitlist entries first (exact dentist, then closing date window, then time in the queue),
/// accepted treatment plans after them.
/// </summary>
public static class CandidateRanker
{
    public const string WaitlistSource = "waitlist";
    public const string PlanSource = "plan";

    public const string SameDentist = "same_dentist";
    public const string AnyDentist = "any_dentist";
    public const string WindowClosing = "window_closing";
    public const string LongWait = "long_wait";
    public const string AcceptedPlan = "accepted_plan";

    // Each tier outweighs everything below it, so the score alone reproduces the order.
    public const int WaitlistBaseWeight = 100;
    public const int SameDentistWeight = 1000;
    public const int WindowClosingWeight = 100;
    public const int WindowClosingDays = 3;
    public const int LongWaitDays = 14;
    public const int MaxQueuePoints = 99;

    public static IReadOnlyList<RankedCandidate> Rank(Guid dentistId, DateOnly slotDate, DateTimeOffset now,
        IEnumerable<WaitlistCandidate> waitlist, IEnumerable<PlanCandidate> plans, int limit)
    {
        var queued = waitlist
            .Where(w => (w.DentistId is null || w.DentistId == dentistId)
                        && (w.PreferredFrom is null || w.PreferredFrom <= slotDate)
                        && (w.PreferredTo is null || w.PreferredTo >= slotDate))
            .Select(w => (Row: Score(w, dentistId, slotDate, now), Since: w.CreatedAt))
            .OrderByDescending(x => x.Row.Score).ThenBy(x => x.Since).ThenBy(x => x.Row.Id)
            .Select(x => x.Row).ToList();

        var taken = queued.Select(x => x.PatientId).ToHashSet();
        var planned = plans.OrderBy(p => p.AcceptedAt).ThenBy(p => p.PlanId)
            .Where(p => taken.Add(p.PatientId)) // one row per patient
            .Select(p => new RankedCandidate(PlanSource, p.PlanId, p.PatientId, p.PatientName, p.Phone,
                QueuePoints(p.AcceptedAt, now), [AcceptedPlan], p.Note));

        return queued.Concat(planned).Take(Math.Max(limit, 0)).ToList();
    }

    private static RankedCandidate Score(WaitlistCandidate w, Guid dentistId, DateOnly slotDate, DateTimeOffset now)
    {
        var score = WaitlistBaseWeight;
        var reasons = new List<string>(3);
        if (w.DentistId == dentistId) { score += SameDentistWeight; reasons.Add(SameDentist); }
        else reasons.Add(AnyDentist);
        if (w.PreferredTo is { } to && to.DayNumber - slotDate.DayNumber is var left && left <= WindowClosingDays)
        {
            score += (WindowClosingDays - left + 1) * WindowClosingWeight;
            reasons.Add(WindowClosing);
        }
        if ((now - w.CreatedAt).TotalDays >= LongWaitDays) reasons.Add(LongWait);
        score += QueuePoints(w.CreatedAt, now);
        return new RankedCandidate(WaitlistSource, w.Id, w.PatientId, w.PatientName, w.Phone, score, reasons, w.Note);
    }

    private static int QueuePoints(DateTimeOffset since, DateTimeOffset now) => Math.Clamp((int)(now - since).TotalDays, 0, MaxQueuePoints);
}
