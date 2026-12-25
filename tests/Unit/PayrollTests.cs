using Dentalis.Application.Finance;
using Dentalis.Domain.Finance;

namespace Dentalis.UnitTests;

public class PayrollCalculatorTests
{
    private static readonly TimeZoneInfo Zone = TimeZoneInfo.FindSystemTimeZoneById("Asia/Dushanbe"); // UTC+5
    private static readonly Guid Run = Guid.NewGuid(), Doctor = Guid.NewGuid();
    private static readonly DateOnly Start = new(2026, 3, 1), End = new(2026, 3, 31);

    private static PayTerms Terms(DateOnly from, decimal percent, decimal fixedAmount = 0, Guid? user = null) =>
        new(Guid.NewGuid(), user ?? Doctor, from, percent, fixedAmount);

    private static PerformedWork Work(int month, int day, int hourUtc, decimal price, int minute = 0, Guid? by = null) =>
        new(by ?? Doctor, new DateTimeOffset(2026, month, day, hourUtc, minute, 0, TimeSpan.Zero), price);

    private static PayrollCalculation Calculate(IReadOnlyCollection<PayTerms> terms, IReadOnlyCollection<PerformedWork> work, bool active = true) =>
        PayrollCalculator.Calculate(Run, Start, End, Zone, [new PayrollStaff(Doctor, "Doctor", active)], terms, work);

    [Fact]
    public void Rule_change_inside_the_period_gives_one_line_per_terms()
    {
        var r = Calculate([Terms(new(2026, 1, 1), 30, 500), Terms(new(2026, 3, 16), 40, 900)],
            [Work(3, 10, 6, 1000), Work(3, 16, 6, 1000), Work(3, 20, 6, 500)]);

        var work = r.Lines.Where(l => l.Kind == PayrollLineKind.Work).ToList();
        Assert.Equal(new List<(decimal, decimal, decimal, int)> { (1000m, 30m, 300m, 1), (1500m, 40m, 600m, 2) },
            work.Select(l => (l.BaseAmount!.Value, l.Percent!.Value, l.Amount, l.WorkCount!.Value)).ToList());
        // The monthly fixed amount is prorated by days: 15/31 of 500 and 16/31 of 900.
        Assert.Equal(706.46m, Assert.Single(r.Lines, l => l.Kind == PayrollLineKind.Fixed).Amount);
        Assert.Empty(r.Warnings);
    }

    [Fact]
    public void Period_boundaries_follow_the_clinic_calendar()
    {
        // 28 Feb 19:00 UTC is 1 March 00:00 in Dushanbe; 31 March 19:00 UTC is already 1 April.
        var r = Calculate([Terms(new(2026, 1, 1), 100)],
            [Work(2, 28, 18, 1, 59), Work(2, 28, 19, 10), Work(3, 31, 18, 100, 59), Work(3, 31, 19, 1000)]);

        var line = Assert.Single(r.Lines);
        Assert.Equal(110m, line.BaseAmount);
        Assert.Equal(2, line.WorkCount);
    }

    [Fact]
    public void Each_line_is_rounded_once()
    {
        var r = Calculate([Terms(new(2026, 1, 1), 33.33m)], [Work(3, 2, 6, 0.10m), Work(3, 3, 6, 0.10m), Work(3, 4, 6, 0.10m)]);
        Assert.Equal(0.10m, Assert.Single(r.Lines).Amount); // 0.30 * 33.33% = 0.09999
    }

    [Fact]
    public void Work_without_terms_author_or_price_is_reported_not_dropped_silently()
    {
        var r = Calculate([Terms(new(2026, 3, 15), 50)],
            [Work(3, 2, 6, 100), Work(3, 20, 6, 0), new PerformedWork(null, new DateTimeOffset(2026, 3, 5, 6, 0, 0, TimeSpan.Zero), 50)]);

        Assert.Contains(r.Warnings, w => w.Code == PayrollWarningCodes.NoRule && w.UserId == Doctor && w.Count == 1);
        Assert.Contains(r.Warnings, w => w.Code == PayrollWarningCodes.NoPrice && w.Count == 1);
        Assert.Contains(r.Warnings, w => w.Code == PayrollWarningCodes.NoAuthor && w.UserId is null && w.Count == 1);
    }

    [Fact]
    public void Zero_percent_is_shown_as_a_zero_line()
    {
        var line = Assert.Single(Calculate([Terms(new(2026, 1, 1), 0)], [Work(3, 2, 6, 700)]).Lines);
        Assert.Equal(0m, line.Amount);
        Assert.Equal(700m, line.BaseAmount);
    }

    [Fact]
    public void Terms_without_work_are_fine_and_an_inactive_employee_gets_no_silent_fixed_amount()
    {
        Assert.Empty(Calculate([Terms(new(2026, 1, 1), 30)], []).Lines);
        Assert.Empty(Calculate([Terms(new(2026, 1, 1), 30)], []).Warnings);

        var inactive = Calculate([Terms(new(2026, 1, 1), 30, 400)], [], active: false);
        Assert.Empty(inactive.Lines);
        Assert.Equal(PayrollWarningCodes.InactiveFixedSkipped, Assert.Single(inactive.Warnings).Code);

        var worked = Calculate([Terms(new(2026, 1, 1), 30, 400)], [Work(3, 2, 6, 100)], active: false);
        Assert.Equal(430m, worked.Lines.Sum(l => l.Signed));
        Assert.Equal(PayrollWarningCodes.InactiveUser, Assert.Single(worked.Warnings).Code);
    }

    [Fact]
    public void Staleness_ignores_adjustments_and_sees_changed_figures()
    {
        var terms = new[] { Terms(new(2026, 1, 1), 30) };
        var stored = Calculate(terms, [Work(3, 2, 6, 100)]).Lines.ToList();
        stored.Add(PayrollLine.Adjustment(Run, Doctor, "Doctor", PayrollLineKind.Bonus, 5, "extra", Guid.NewGuid()));

        Assert.False(PayrollCalculator.Differs(stored, Calculate(terms, [Work(3, 2, 6, 100)]).Lines));
        Assert.True(PayrollCalculator.Differs(stored, Calculate(terms, [Work(3, 2, 6, 100), Work(3, 3, 6, 1)]).Lines));
    }

    [Fact]
    public void A_run_is_posted_only_with_figures_taken_after_the_period()
    {
        var run = PayrollRun.Create(Start, End, null, Guid.NewGuid(), DateTimeOffset.UnixEpoch);
        Assert.Throws<InvalidOperationException>(() => run.Post(End, Guid.NewGuid(), DateTimeOffset.UnixEpoch));
        run.Post(End.AddDays(1), Guid.NewGuid(), DateTimeOffset.UnixEpoch);
        Assert.Throws<InvalidOperationException>(run.EnsureDraft);
    }

    [Theory]
    [InlineData(2026, 2)] // 28 days
    [InlineData(2028, 2)] // 29 days
    [InlineData(2026, 4)] // 30 days
    [InlineData(2026, 3)] // 31 days
    public void Parts_of_a_month_add_up_to_the_monthly_amount_exactly(int year, int month)
    {
        var last = DateTime.DaysInMonth(year, month);
        decimal Part(int from, int to) => PayrollCalculator.FixedPart(new(year, month, from), new(year, month, to), _ => 1000m);

        Assert.Equal(1000m, Part(1, last));
        Assert.Equal(1000m, Part(1, 10) + Part(11, 20) + Part(21, last));
        Assert.Equal(1000m, Enumerable.Range(1, last).Sum(day => Part(day, day)));
        Assert.Equal(Math.Round(10000m / last, 2), Part(1, 10));
    }

    [Fact]
    public void A_fixed_amount_over_two_months_uses_the_days_of_each()
    {
        var total = PayrollCalculator.FixedPart(new(2026, 3, 16), new(2026, 4, 15), d => d.Month == 3 ? 3100m : 3000m);
        Assert.Equal(1600m + 1500m, total);
    }

    [Fact]
    public void The_newest_version_of_a_date_replaces_the_earlier_one()
    {
        var wrong = Terms(new(2026, 1, 1), 30, 900);
        var right = Terms(new(2026, 1, 1), 40, 100) with { Version = 2 };
        var r = Calculate([right, wrong], [Work(3, 2, 6, 1000)]);

        Assert.Equal(400m, Assert.Single(r.Lines, l => l.Kind == PayrollLineKind.Work).Amount);
        Assert.Equal(100m, Assert.Single(r.Lines, l => l.Kind == PayrollLineKind.Fixed).Amount);
    }

    private static readonly Guid LineA = new("00000000-0000-0000-0000-000000000001"), LineB = new("00000000-0000-0000-0000-000000000002");

    private static DateTimeOffset Noon(int month, int day) => new(2026, month, day, 7, 0, 0, TimeSpan.Zero);

    private static InvoiceMoney Invoice(params ReceivedPayment[] payments) =>
        new(Noon(3, 5), [new MoneyLine(LineA, 100, Doctor), new MoneyLine(LineB, 300, null)], payments);

    private static PayTerms OnMoney(DateOnly from) => Terms(from, 10) with { Basis = PayBasis.Payments };

    private static PayrollCalculation Month(int month, PayTerms[] terms, InvoiceMoney invoice, params CountedShare[] counted) =>
        PayrollCalculator.Calculate(Run, new(2026, month, 1), new(2026, month, DateTime.DaysInMonth(2026, month)), Zone,
            [new PayrollStaff(Doctor, "Doctor", true)], terms, [], new MoneyInput([invoice], counted));

    [Fact]
    public void Money_received_is_shared_over_the_lines_in_proportion()
    {
        var r = Month(3, [OnMoney(new(2026, 1, 1))], Invoice(new ReceivedPayment(Noon(3, 10), 200, Noon(3, 10))));

        var line = Assert.Single(r.Lines);
        Assert.Equal((PayrollLineKind.Received, 50m, 5m), (line.Kind, line.BaseAmount!.Value, line.Amount));
        Assert.Equal(50m, Assert.Single(r.Shares).Amount);
        Assert.Equal(1, Assert.Single(r.Warnings, w => w.Code == PayrollWarningCodes.Unattributed).Count);
    }

    [Fact]
    public void A_later_payment_counts_later_and_nothing_counts_twice()
    {
        var terms = new[] { OnMoney(new(2026, 1, 1)) };
        var invoice = Invoice(new ReceivedPayment(Noon(3, 10), 200, Noon(3, 10)), new ReceivedPayment(Noon(4, 2), 200, Noon(4, 2)));
        var march = new CountedShare(LineA, Doctor, 50, false);

        Assert.Equal(50m, Assert.Single(Month(4, terms, invoice, march).Lines).BaseAmount);
        Assert.Empty(Month(4, terms, invoice, march, new CountedShare(LineA, Doctor, 50, false)).Lines);
    }

    [Fact]
    public void A_refund_is_subtracted_in_the_period_it_happens()
    {
        var invoice = Invoice(new ReceivedPayment(Noon(3, 10), 200, Noon(3, 10)), new ReceivedPayment(Noon(4, 2), -200, Noon(3, 10)));

        var line = Assert.Single(Month(4, [OnMoney(new(2026, 1, 1))], invoice, new CountedShare(LineA, Doctor, 50, false)).Lines);
        Assert.Equal((PayrollLineKind.Refund, 50m, -5m), (line.Kind, line.BaseAmount!.Value, line.Signed));
    }

    [Fact]
    public void Money_for_an_invoice_issued_on_the_work_basis_is_not_paid_again()
    {
        var r = Month(3, [Terms(new(2026, 1, 1), 30), OnMoney(new(2026, 3, 16))], Invoice(new ReceivedPayment(Noon(3, 20), 400, Noon(3, 20))));
        Assert.Empty(r.Lines);
    }

    [Theory]
    [InlineData("2026-03-01", true)]
    [InlineData("2025-09-01", false)]
    public void Money_after_a_recent_change_of_basis_asks_for_a_check(string change, bool warned)
    {
        var r = Month(3, [Terms(new(2025, 1, 1), 30), OnMoney(DateOnly.Parse(change, System.Globalization.CultureInfo.InvariantCulture))], Invoice(new ReceivedPayment(Noon(3, 20), 400, Noon(3, 20))));
        Assert.Equal(10m, Assert.Single(r.Lines).Amount);
        Assert.Equal(warned, r.Warnings.Any(w => w.Code == PayrollWarningCodes.BasisChanged && w.UserId == Doctor && w.Count == 1));
    }

    [Fact]
    public void Work_done_on_the_payments_basis_is_not_also_paid_as_work()
    {
        var r = Calculate([OnMoney(new(2026, 1, 1))], [Work(3, 2, 6, 1000)]);
        Assert.Empty(r.Lines);
    }

}
