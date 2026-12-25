using Dentalis.Application.Tasks;
using Dentalis.Domain.Clinical;
using Dentalis.Domain.Inventory;
using Dentalis.Domain.Scheduling;
using Dentalis.Domain.Security;
using Dentalis.Domain.Tasks;

namespace Dentalis.UnitTests;

public class CareTaskTests
{
    private static readonly TimeZoneInfo Dushanbe = TimeZoneInfo.FindSystemTimeZoneById("Asia/Dushanbe");

    // 15 June 2026, 12:00 in Dushanbe (UTC+5).
    private static readonly RuleClock Clock = new(new DateTimeOffset(2026, 6, 15, 7, 0, 0, TimeSpan.Zero), Dushanbe);
    private static readonly Guid Patient = Guid.NewGuid();
    private static readonly Guid Subject = Guid.NewGuid();

    private static DateTimeOffset At(int year, int month, int day, int hourUtc = 7) => new(year, month, day, hourUtc, 0, 0, TimeSpan.Zero);
    private static DateOnly Day(int month, int day) => new(2026, month, day);

    [Fact]
    public void Recall_fires_from_exactly_n_months_and_not_when_a_visit_is_booked()
    {
        VisitHistoryRow Row(DateTimeOffset last, bool future = false) => new(Patient, last, future);

        Assert.Single(CareRules.Recall([Row(At(2025, 12, 15))], Clock, 6));
        Assert.Empty(CareRules.Recall([Row(At(2025, 12, 16))], Clock, 6));
        Assert.Empty(CareRules.Recall([Row(At(2025, 1, 1), future: true)], Clock, 6));
        Assert.Empty(CareRules.Recall([new VisitHistoryRow(Patient, null, false)], Clock, 6));
    }

    [Fact]
    public void Days_are_counted_in_the_clinic_time_zone()
    {
        // 20:00 UTC on 15 December is already 16 December in Dushanbe: not six months old yet.
        var row = new VisitHistoryRow(Patient, At(2025, 12, 15, 20), false);

        Assert.Empty(CareRules.Recall([row], Clock, 6));
        Assert.Single(CareRules.Recall([row], Clock with { Zone = TimeZoneInfo.Utc }, 6));
    }

    [Fact]
    public void The_same_situation_always_gives_the_same_key()
    {
        var row = new VisitHistoryRow(Patient, At(2025, 1, 10), false);

        var first = CareRules.Recall([row], Clock, 6).Single();
        var later = CareRules.Recall([row], Clock with { Now = Clock.Now.AddDays(40) }, 6).Single();

        Assert.Equal(first.Key, later.Key);
        Assert.Equal($"recall:{Patient:N}:20250110", first.Key);
    }

    [Fact]
    public void No_show_window_limits_new_tasks_but_keeps_open_ones()
    {
        NoShowRow Row(DateTimeOffset at, bool later = false) => new(Subject, Patient, at, later);

        Assert.Single(CareRules.NoShow([Row(At(2026, 5, 16))], Clock, 30));
        Assert.Empty(CareRules.NoShow([Row(At(2026, 5, 15))], Clock, 30));
        Assert.Single(CareRules.NoShow([Row(At(2026, 5, 15))], Clock, 30, new HashSet<Guid> { Subject }));
        Assert.Empty(CareRules.NoShow([Row(At(2026, 6, 10), later: true)], Clock, 30));
        Assert.Empty(CareRules.NoShow([Row(At(2026, 6, 16))], Clock, 30));
    }

    [Fact]
    public void Plan_rules_respect_status_age_and_bookings()
    {
        PlanRow Row(PlanStatus status, DateTimeOffset since, int open = 2, bool future = false) =>
            new(Subject, Patient, status, since, open, future, null);

        Assert.Single(CareRules.PlanUnaccepted([Row(PlanStatus.Proposed, At(2026, 6, 1))], Clock, 14));
        Assert.Empty(CareRules.PlanUnaccepted([Row(PlanStatus.Proposed, At(2026, 6, 2))], Clock, 14));
        Assert.Empty(CareRules.PlanUnaccepted([Row(PlanStatus.Accepted, At(2026, 1, 1))], Clock, 14));

        var draft = CareRules.PlanUnscheduled([Row(PlanStatus.Accepted, At(2026, 6, 8))], Clock, 7).Single();
        Assert.Equal($"plan-unscheduled:{Subject:N}:none", draft.Key);
        Assert.Equal("2", draft.Params["count"]);
        Assert.Empty(CareRules.PlanUnscheduled([Row(PlanStatus.Accepted, At(2026, 6, 9))], Clock, 7));
        Assert.Empty(CareRules.PlanUnscheduled([Row(PlanStatus.Accepted, At(2026, 1, 1), open: 0)], Clock, 7));
        Assert.Empty(CareRules.PlanUnscheduled([Row(PlanStatus.Accepted, At(2026, 1, 1), future: true)], Clock, 7));
    }

    [Fact]
    public void Debt_needs_an_outstanding_amount_and_age()
    {
        DebtRow Row(decimal outstanding, DateTimeOffset issued) => new(Subject, Patient, 7, "TJS", outstanding, issued);

        var draft = CareRules.Debt([Row(150.5m, At(2026, 5, 16))], Clock, 30).Single();
        Assert.Equal("150.50", draft.Params["amount"]);
        Assert.Empty(CareRules.Debt([Row(150.5m, At(2026, 5, 17))], Clock, 30));
        Assert.Empty(CareRules.Debt([Row(0m, At(2026, 1, 1))], Clock, 30));
    }

    [Fact]
    public void Birthday_covers_the_window_year_end_and_leap_day()
    {
        BirthdayRow Born(int month, int day) => new(Patient, new DateOnly(1992, month, day));

        Assert.Single(CareRules.Birthday([Born(6, 15)], Clock, 0));
        Assert.Empty(CareRules.Birthday([Born(6, 16)], Clock, 0));
        Assert.Empty(CareRules.Birthday([Born(6, 14)], Clock, 30));

        var newYear = new RuleClock(At(2026, 12, 30), Dushanbe);
        Assert.Equal("2027-01-02", CareRules.Birthday([Born(1, 2)], newYear, 5).Single().Params["date"]);

        var february = new RuleClock(At(2027, 2, 28), Dushanbe);
        Assert.Equal("2027-02-28", CareRules.Birthday([Born(2, 29)], february, 0).Single().Params["date"]);
    }

    [Fact]
    public void Unconfirmed_visit_is_only_a_future_day_in_the_window()
    {
        UpcomingRow Row(DateTimeOffset at, AppointmentStatus status = AppointmentStatus.Scheduled) => new(Subject, Patient, at, status);

        var draft = CareRules.UnconfirmedVisit([Row(At(2026, 6, 16, 4))], Clock, 1).Single();
        Assert.Equal("09:00", draft.Params["time"]);
        Assert.Empty(CareRules.UnconfirmedVisit([Row(At(2026, 6, 15, 10))], Clock, 1));
        Assert.Empty(CareRules.UnconfirmedVisit([Row(At(2026, 6, 17))], Clock, 1));
        Assert.Empty(CareRules.UnconfirmedVisit([Row(At(2026, 6, 16), AppointmentStatus.Cancelled)], Clock, 1));
    }

    [Fact]
    public void Lab_and_equipment_boundaries()
    {
        LabRow Lab(DateOnly due, LabOrderStatus status = LabOrderStatus.Sent) => new(Subject, Patient, "Lab", due, status);
        Assert.Single(CareRules.LabOverdue([Lab(Day(6, 14))], Clock, 0));
        Assert.Empty(CareRules.LabOverdue([Lab(Day(6, 15))], Clock, 0));
        Assert.Empty(CareRules.LabOverdue([Lab(Day(6, 14))], Clock, 1));

        EquipmentRow Equipment(DateOnly? next, bool active = true) => new(Subject, "Autoclave", next, active);
        Assert.Single(CareRules.EquipmentService([Equipment(Day(6, 22))], Clock, 7));
        Assert.Empty(CareRules.EquipmentService([Equipment(Day(6, 23))], Clock, 7));
        Assert.Empty(CareRules.EquipmentService([Equipment(Day(6, 1), active: false), Equipment(null)], Clock, 7));
    }

    [Fact]
    public void Stock_rules_boundaries_and_new_receipt_starts_a_new_shortage()
    {
        StockRow Stock(decimal usable, decimal min, Guid? batch = null) => new(Subject, "Gloves", "pcs", usable, min, batch);
        Assert.Single(CareRules.LowStock([Stock(4, 5)]));
        Assert.Empty(CareRules.LowStock([Stock(5, 5)]));
        Assert.Empty(CareRules.LowStock([Stock(0, 0)]));
        Assert.NotEqual(CareRules.LowStock([Stock(1, 5)]).Single().Key, CareRules.LowStock([Stock(1, 5, Guid.NewGuid())]).Single().Key);

        BatchRow Batch(DateOnly? expires, decimal remaining = 1) => new(Subject, "Anaesthetic", "B1", expires, remaining);
        Assert.Single(CareRules.ExpiringStock([Batch(Day(7, 15))], Clock, 30));
        Assert.Empty(CareRules.ExpiringStock([Batch(Day(7, 16)), Batch(null), Batch(Day(6, 1), 0)], Clock, 30));
    }

    [Fact]
    public void Health_history_is_requested_only_before_a_first_visit()
    {
        FirstVisitRow Row(DateTimeOffset next, bool past = false, bool health = false) => new(Patient, next, past, health);

        Assert.Single(CareRules.HealthMissing([Row(At(2026, 6, 18))], Clock, 3));
        Assert.Empty(CareRules.HealthMissing([Row(At(2026, 6, 19))], Clock, 3));
        Assert.Empty(CareRules.HealthMissing([Row(At(2026, 6, 16), past: true), Row(At(2026, 6, 16), health: true)], Clock, 3));
    }

    [Fact]
    public void Every_rule_has_a_permission_a_default_and_a_valid_threshold()
    {
        var kinds = Enum.GetValues<TaskKind>().Where(k => k != TaskKind.Manual).ToList();

        Assert.Equal(kinds, CareRules.Defaults.Select(d => d.Kind).Order().ToList());
        Assert.All(CareRules.Defaults, d =>
        {
            var (min, max) = CareRules.ThresholdRange(d.Kind);
            Assert.InRange(d.Threshold, min, max);
            Assert.NotNull(CareRules.PermissionFor(d.Kind));
        });
        Assert.Equal(Permissions.FinanceRead, CareRules.PermissionFor(TaskKind.Debt));
        Assert.Equal(Permissions.ClinicalRead, CareRules.PermissionFor(TaskKind.HealthMissing));
        Assert.False(CareRules.Defaults.Single(d => d.Kind == TaskKind.Birthday).Enabled);
    }

    [Fact]
    public void Reconciliation_deduplicates_resolves_and_respects_manual_closing()
    {
        TaskDraft Draft(string key) => new(TaskKind.Debt, key, Patient, Subject, new Dictionary<string, string>());
        ExistingTask Existing(string key, TaskState state, bool system = false, TaskKind kind = TaskKind.Debt) => new(Guid.NewGuid(), kind, key, state, system);

        var gone = Existing("gone", TaskState.Open);
        var back = Existing("back", TaskState.Done, system: true);
        var closedByPerson = Existing("closed", TaskState.Done);
        var disabledRule = Existing("other", TaskState.Open, kind: TaskKind.Recall);
        var plan = Reconciler.Plan(
            [Draft("new"), Draft("new"), Draft("back"), Draft("closed")],
            [gone, back, closedByPerson, disabledRule],
            new HashSet<TaskKind> { TaskKind.Debt });

        Assert.Equal("new", Assert.Single(plan.Create).Key);
        Assert.Equal(back.Id, Assert.Single(plan.Reopen).Id);
        Assert.Equal(gone.Id, Assert.Single(plan.Resolve));
        Assert.Empty(plan.Refresh);
    }

    [Fact]
    public void Task_lifecycle_guards_states_and_counts_versions()
    {
        var task = CareTask.CreateManual("Call back", null, null, null, Day(6, 15), TaskPriority.Normal, false, Guid.NewGuid());

        Assert.Throws<ArgumentException>(() => task.Snooze(Day(6, 15), Day(6, 15)));
        task.Snooze(Day(6, 20), Day(6, 15));
        Assert.Equal(Day(6, 20), task.DueOn);
        task.Start();
        task.Complete(Guid.NewGuid(), Clock.Now);
        Assert.Throws<InvalidOperationException>(() => task.Assign(null));
        task.Reopen();
        task.ResolveBySystem(Clock.Now);

        Assert.True(task.ResolvedBySystem);
        Assert.Null(task.ClosedById);
        Assert.Equal(5, task.Version);
    }

    [Fact]
    public void A_sterilization_link_is_cancelled_by_a_reversing_entry_with_a_reason()
    {
        var use = SterilizationUse.Link(Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid());

        Assert.Throws<ArgumentException>(() => use.Reverse(" ", Guid.NewGuid()));
        var reversal = use.Reverse("Wrong pack", Guid.NewGuid());

        Assert.Equal(use.Id, reversal.ReversesId);
        Assert.Throws<InvalidOperationException>(() => reversal.Reverse("Again", Guid.NewGuid()));
    }
}
