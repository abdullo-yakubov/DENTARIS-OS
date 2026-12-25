using Dentalis.Application.Scheduling;
using Dentalis.Domain.Scheduling;

namespace Dentalis.UnitTests;

public class ScheduleTests
{
    private static readonly DateTimeOffset Nine = new(2027, 3, 1, 9, 0, 0, TimeSpan.Zero);
    private static DateTimeOffset At(int minutes) => Nine.AddMinutes(minutes);
    private static Interval Span(int from, int to) => new(At(from), At(to));
    private static readonly Guid Dentist = Guid.Parse("00000000-0000-0000-0000-000000000001");

    private static Appointment Visit()
    {
        var a = new Appointment { DentistId = Dentist };
        a.SetTime(At(0), At(30));
        return a;
    }

    [Fact]
    public void Overlapping_intervals_are_merged_and_clipped_to_working_hours()
    {
        Interval[] busy = [Span(-60, 30), Span(15, 60), Span(60, 90), Span(100, 100), Span(480, 600)];
        Assert.Equal(150, Intervals.BookedMinutes(busy, Span(0, 540))); // 0-90 and 480-540
        Assert.Equal([Span(-60, 90), Span(480, 600)], Intervals.Merge(busy));
    }

    [Theory]
    [InlineData(0, 0, 0)]
    [InlineData(30, 0, 0)]
    [InlineData(270, 540, 50)]
    [InlineData(900, 540, 100)]
    public void Utilisation_is_a_bounded_integer_and_zero_without_capacity(int booked, int capacity, int expected) =>
        Assert.Equal(expected, Intervals.Percent(booked, capacity));

    [Fact]
    public void Working_hours_follow_the_time_zone_across_daylight_saving()
    {
        var zone = TimeZoneInfo.FindSystemTimeZoneById("Europe/Berlin");
        var winter = ClinicTime.WorkingHours(new DateOnly(2027, 3, 27), new(9, 0), new(18, 0), zone);
        var summer = ClinicTime.WorkingHours(new DateOnly(2027, 3, 28), new(9, 0), new(18, 0), zone);
        Assert.Equal(8, winter.Start.Hour);
        Assert.Equal(7, summer.Start.Hour);
        Assert.Equal(23 * 60, ClinicTime.CalendarDay(new DateOnly(2027, 3, 28), zone).Minutes);
        // 02:30 does not exist that night and moves forward to 03:00 local.
        Assert.Equal(new DateTimeOffset(2027, 3, 28, 1, 0, 0, TimeSpan.Zero), ClinicTime.ToUtc(new DateOnly(2027, 3, 28), new(2, 30), zone));
    }

    [Fact]
    public void Timestamps_are_recorded_once()
    {
        var a = Visit();
        a.ChangeStatus(AppointmentStatus.Arrived, At(1));
        a.ChangeStatus(AppointmentStatus.InProgress, At(11));
        a.ChangeStatus(AppointmentStatus.Arrived, At(20));
        a.ChangeStatus(AppointmentStatus.Completed, At(40));
        Assert.Equal((At(1), At(11), At(40)), (a.ArrivedAt!.Value, a.StartedAt!.Value, a.CompletedAt!.Value));
    }

    [Fact]
    public void Waiting_time_is_unknown_rather_than_zero()
    {
        var utc = TimeZoneInfo.Utc;
        Assert.Null(WaitTime.Minutes(AppointmentStatus.InProgress, null, At(10), At(20), utc));
        Assert.Null(WaitTime.Minutes(AppointmentStatus.Completed, At(0), null, At(20), utc));
        Assert.Null(WaitTime.Minutes(AppointmentStatus.Arrived, At(0), null, At(0).AddDays(1), utc));
        Assert.Null(WaitTime.Minutes(AppointmentStatus.InProgress, At(10), At(5), At(20), utc));
        Assert.Equal(12, WaitTime.Minutes(AppointmentStatus.Arrived, At(0), null, At(12), utc));
        Assert.Equal(7, WaitTime.Minutes(AppointmentStatus.Completed, At(0), At(7), At(500), utc));
    }

    [Theory]
    [InlineData(AppointmentStatus.Arrived)]
    [InlineData(AppointmentStatus.InProgress)]
    [InlineData(AppointmentStatus.Completed)]
    [InlineData(AppointmentStatus.NoShow)]
    public void Only_a_visit_that_has_not_started_can_be_moved(AppointmentStatus status)
    {
        var a = Visit();
        a.ChangeStatus(status, At(0));
        Assert.Throws<InvalidOperationException>(() => a.Reschedule(At(60), At(90), Dentist, null));
    }

    [Fact]
    public void A_new_time_needs_a_new_confirmation_but_a_new_chair_does_not()
    {
        var a = Visit();
        a.ChangeStatus(AppointmentStatus.Confirmed, At(0));
        var chair = Guid.NewGuid();
        a.Reschedule(At(0), At(30), Dentist, chair);
        Assert.Equal((AppointmentStatus.Confirmed, (Guid?)chair), (a.Status, a.ChairId));
        a.Reschedule(At(60), At(90), Dentist, chair);
        Assert.Equal((AppointmentStatus.Scheduled, At(60)), (a.Status, a.StartsAt));
    }

    private static IReadOnlyList<Slot> Find(DateTimeOffset now, Interval[] busy, Interval[]? chair = null, int limit = 50) =>
        SlotFinder.Find(new SlotSearch(30, 30, now, limit, [Span(0, 240)], [new SlotDentist(Dentist, "A", busy)], chair ?? []));

    [Fact]
    public void Slots_that_close_holes_rank_first_and_ties_are_stable()
    {
        Interval[] busy = [Span(60, 90), Span(120, 150)];
        var slots = Find(At(-60), busy);
        Assert.Equal(At(90), slots[0].StartsAt);
        Assert.Contains(SlotFinder.FillsGap, slots[0].Reasons);
        Assert.Contains(SlotFinder.Adjacent, slots[0].Reasons);
        Assert.Equal(At(30), slots[1].StartsAt); // earliest of the other adjacent slots
        Assert.Equal(At(150), slots[2].StartsAt);
        Assert.Contains(SlotFinder.Soonest, slots.Single(s => s.StartsAt == At(0)).Reasons);
        Assert.All(slots, s => Assert.Contains(SlotFinder.LowLoad, s.Reasons));
        Assert.Equal(slots.Select(s => s.StartsAt), Find(At(-60), busy).Select(s => s.StartsAt));
    }

    [Fact]
    public void Slots_are_never_in_the_past_and_respect_the_chair()
    {
        var slots = Find(At(95), [Span(0, 60)], [Span(150, 210)]);
        Assert.NotEmpty(slots);
        Assert.All(slots, s => Assert.True(s.StartsAt >= At(95)));
        Assert.All(slots, s => Assert.False(s.StartsAt < At(210) && s.EndsAt > At(150)));
        Assert.Empty(Find(At(400), []));
    }

    [Fact]
    public void Candidates_are_ranked_by_dentist_then_window_then_queue_and_plans_come_last()
    {
        var day = new DateOnly(2027, 3, 1);
        WaitlistCandidate W(string name, Guid? dentist, DateOnly? to, int daysAgo, DateOnly? from = null) =>
            new(Guid.NewGuid(), Guid.NewGuid(), name, null, dentist, from, to, Nine.AddDays(-daysAgo), null);
        var queued = W("same", Dentist, null, 0);
        WaitlistCandidate[] waitlist =
        [
            W("old", null, null, 200), W("closing", null, day.AddDays(1), 1), queued,
            W("other dentist", Guid.NewGuid(), null, 9), W("too late", null, null, 9, day.AddDays(1)), W("expired", null, day.AddDays(-1), 9),
        ];
        PlanCandidate[] plans =
        [
            new(Guid.NewGuid(), Guid.NewGuid(), "plan", null, Nine.AddDays(-300), "Crown"),
            new(Guid.NewGuid(), queued.PatientId, "duplicate", null, Nine.AddDays(-1), "Filling"),
        ];

        var ranked = CandidateRanker.Rank(Dentist, day, Nine, waitlist, plans, 20);

        Assert.Equal(["same", "closing", "old", "plan"], ranked.Select(r => r.PatientName));
        Assert.Equal([CandidateRanker.SameDentist], ranked[0].Reasons);
        Assert.Equal([CandidateRanker.AnyDentist, CandidateRanker.WindowClosing], ranked[1].Reasons);
        Assert.Equal([CandidateRanker.AnyDentist, CandidateRanker.LongWait], ranked[2].Reasons);
        Assert.Equal([CandidateRanker.AcceptedPlan], ranked[3].Reasons);
        Assert.True(ranked.Zip(ranked.Skip(1)).All(p => p.First.Score > p.Second.Score));
    }
}
