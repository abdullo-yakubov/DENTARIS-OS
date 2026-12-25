using Tabassum.Domain.Messaging;
using Tabassum.Domain.Scheduling;

namespace Tabassum.UnitTests;

public class QueueTests
{
    private static readonly DateTimeOffset Now = new(2027, 1, 15, 5, 0, 0, TimeSpan.Zero);
    private static readonly Guid Dentist = Guid.NewGuid();

    [Theory]
    [InlineData(1, "A-01")]
    [InlineData(99, "A-99")]
    [InlineData(100, "B-01")]
    [InlineData(199, "C-01")]
    public void Codes_are_short_and_readable(int number, string code) => Assert.Equal(code, QueueNumbering.Code(number));

    [Fact]
    public void Numbering_starts_at_one() => Assert.Throws<ArgumentOutOfRangeException>(() => QueueNumbering.Code(0));

    [Theory]
    [InlineData(QueueState.Waiting, AppointmentStatus.Arrived, QueueView.Waiting)]
    [InlineData(QueueState.Called, AppointmentStatus.Arrived, QueueView.Called)]
    [InlineData(QueueState.Called, AppointmentStatus.InProgress, QueueView.InService)]
    [InlineData(QueueState.Done, AppointmentStatus.InProgress, QueueView.Done)]
    [InlineData(QueueState.Waiting, AppointmentStatus.Completed, QueueView.Done)]
    [InlineData(QueueState.Called, AppointmentStatus.Cancelled, QueueView.Removed)]
    [InlineData(QueueState.Skipped, AppointmentStatus.NoShow, QueueView.Removed)]
    public void Effective_state_follows_the_appointment(QueueState state, AppointmentStatus appointment, QueueView view) =>
        Assert.Equal(view, QueueRules.Effective(state, appointment));

    [Theory]
    [InlineData(QueueAction.Call, QueueView.Waiting, true)]
    [InlineData(QueueAction.Call, QueueView.Called, true)]
    [InlineData(QueueAction.Call, QueueView.InService, false)]
    [InlineData(QueueAction.Call, QueueView.Skipped, false)]
    [InlineData(QueueAction.Return, QueueView.Skipped, true)]
    [InlineData(QueueAction.Return, QueueView.Waiting, false)]
    [InlineData(QueueAction.Finish, QueueView.InService, true)]
    [InlineData(QueueAction.Finish, QueueView.Done, false)]
    [InlineData(QueueAction.Start, QueueView.Removed, false)]
    public void Actions_are_limited_by_state(QueueAction action, QueueView view, bool allowed) =>
        Assert.Equal(allowed, QueueRules.Allows(action, view));

    [Fact]
    public void Ticket_call_recall_skip_and_return()
    {
        var ticket = QueueTicket.Issue(Guid.NewGuid(), Guid.NewGuid(), new DateOnly(2027, 1, 15), 7, Now);
        Assert.Equal("A-07", ticket.Code);

        ticket.Call(Now, null, "Room 2");
        Assert.False(QueueCall.For(ticket, null).IsRecall);
        ticket.Call(Now.AddMinutes(1), null, "Room 2");
        Assert.True(QueueCall.For(ticket, null).IsRecall);

        ticket.Skip(Now.AddMinutes(2));
        Assert.Throws<InvalidOperationException>(() => ticket.Call(Now, null, null));
        ticket.ReturnToQueue();
        Assert.Equal(QueueState.Waiting, ticket.State);
        Assert.Null(ticket.CalledAt);
        Assert.Null(ticket.Place);

        ticket.Finish(Now.AddMinutes(30));
        Assert.Throws<InvalidOperationException>(() => ticket.Finish(Now));
        Assert.Throws<InvalidOperationException>(() => ticket.ReturnToQueue());
    }

    private static QueueEstimateInput Waiting(Guid key, int startsInMinutes, int number = 1, DateTimeOffset? calledAt = null) =>
        new(key, Dentist, Now.AddMinutes(startsInMinutes), 30, Now.AddMinutes(-10), number, calledAt);

    [Fact]
    public void Estimate_queues_behind_the_visit_in_progress()
    {
        var first = Guid.NewGuid();
        var second = Guid.NewGuid();
        var result = QueueEstimator.Compute(Now,
            [new QueueActiveVisit(Dentist, Now.AddMinutes(-10), 30)],
            [Waiting(second, 10, 2), Waiting(first, 0)]);

        Assert.Equal(20, result[first].WaitMinutes);
        Assert.Equal(20, result[first].DelayMinutes);
        Assert.Equal(50, result[second].WaitMinutes);
        Assert.Equal(40, result[second].DelayMinutes);
    }

    [Fact]
    public void Estimate_waits_for_the_promised_time_unless_called()
    {
        var early = Guid.NewGuid();
        Assert.Equal(45, QueueEstimator.Compute(Now, [], [Waiting(early, 45)])[early].WaitMinutes);
        Assert.Equal(0, QueueEstimator.Compute(Now, [], [Waiting(early, 45, calledAt: Now)])[early].WaitMinutes);
    }

    [Fact]
    public void Estimate_gives_an_overrunning_visit_a_little_more_time()
    {
        var key = Guid.NewGuid();
        var result = QueueEstimator.Compute(Now, [new QueueActiveVisit(Dentist, Now.AddMinutes(-60), 30)], [Waiting(key, -15)]);
        Assert.Equal(QueueEstimator.OverrunMinutes, result[key].WaitMinutes);
        Assert.Equal(20, result[key].DelayMinutes);
    }

    [Theory]
    [InlineData(14, "none")]
    [InlineData(15, "delayed")]
    [InlineData(30, "late")]
    public void Warning_follows_thresholds(int delay, string level) => Assert.Equal(level, QueueEstimator.Warning(delay));

    [Fact]
    public void Every_default_message_renders_and_uses_known_placeholders()
    {
        var values = MessageTexts.Placeholders.ToDictionary(p => p, _ => "x");
        foreach (var kind in Enum.GetValues<MessageKind>())
            foreach (var language in MessageTexts.Languages)
            {
                var template = MessageTexts.Default(kind, language);
                Assert.Empty(MessageTexts.UnknownPlaceholders(template));
                var (text, missing) = MessageTexts.Render(template, values);
                Assert.Empty(missing);
                Assert.DoesNotContain("{", text);
            }
    }

    [Fact]
    public void Rendering_reports_what_it_cannot_fill()
    {
        Assert.Equal(new[] { "diagnosis" }, MessageTexts.UnknownPlaceholders("{firstName} {diagnosis}"));
        var (_, missing) = MessageTexts.Render("{firstName} {amount} {diagnosis}", new Dictionary<string, string> { ["firstName"] = "A", ["diagnosis"] = "x" });
        Assert.Equal(new[] { "amount", "diagnosis" }, missing);
        Assert.Empty(MessageTexts.Render("Tel: {clinicPhone}", new Dictionary<string, string> { ["clinicPhone"] = "" }).Missing);
    }

    [Theory]
    [InlineData("20:59", false)]
    [InlineData("21:00", true)]
    [InlineData("03:00", true)]
    [InlineData("08:59", true)]
    [InlineData("09:00", false)]
    public void Quiet_hours_wrap_over_midnight(string time, bool quiet) =>
        Assert.Equal(quiet, QuietHours.IsQuiet(TimeOnly.Parse(time, System.Globalization.CultureInfo.InvariantCulture), new TimeOnly(21, 0), new TimeOnly(9, 0)));

    [Fact]
    public void Equal_quiet_hours_are_switched_off() => Assert.False(QuietHours.IsQuiet(new TimeOnly(10, 0), new TimeOnly(10, 0), new TimeOnly(10, 0)));
}
