using Tabassum.Application.Scheduling;
using Tabassum.Domain.Finance;

namespace Tabassum.Application.Finance;

public sealed record PayTerms(Guid RuleId, Guid UserId, DateOnly EffectiveFrom, decimal Percent, decimal FixedAmount,
    PayBasis Basis = PayBasis.Work, int Version = 1);
/// <summary>One performed treatment-plan item: who, when and its price. Deliberately nothing clinical.</summary>
public sealed record PerformedWork(Guid? DoneById, DateTimeOffset DoneAt, decimal Price);
public sealed record PayrollStaff(Guid UserId, string Name, bool IsActive);
public sealed record PayrollWarning(string Code, Guid? UserId, string? Name, int Count);

public sealed record MoneyLine(Guid LineId, decimal Total, Guid? DentistId);
/// <summary>A payment (positive) or its reversal (negative). <see cref="OriginalAt"/> is the date of the payment itself.</summary>
public sealed record ReceivedPayment(DateTimeOffset At, decimal Signed, DateTimeOffset OriginalAt);
public sealed record InvoiceMoney(DateTimeOffset IssuedAt, IReadOnlyList<MoneyLine> Lines, IReadOnlyList<ReceivedPayment> Payments);
/// <summary>Money of a line already counted by another draft or posted run; <see cref="Later"/> marks a later period.</summary>
public sealed record CountedShare(Guid LineId, Guid UserId, decimal Amount, bool Later);
public sealed record MoneyInput(IReadOnlyCollection<InvoiceMoney> Invoices, IReadOnlyCollection<CountedShare> Counted);

public sealed record PayrollCalculation(IReadOnlyList<PayrollLine> Lines, IReadOnlyList<PayrollWarning> Warnings)
{
    public IReadOnlyList<PayrollMoneyShare> Shares { get; init; } = [];
}

public static class PayrollWarningCodes
{
    /// <summary>Work done on a date when the author had no pay terms: not paid.</summary>
    public const string NoRule = "no_rule";
    /// <summary>Work of a deactivated employee (paid if terms exist).</summary>
    public const string InactiveUser = "inactive_user";
    /// <summary>A deactivated employee without work in the period: the fixed amount is not added.</summary>
    public const string InactiveFixedSkipped = "inactive_fixed_skipped";
    /// <summary>Performed work without an author: paid to nobody.</summary>
    public const string NoAuthor = "no_author";
    /// <summary>Performed work with a zero price.</summary>
    public const string NoPrice = "no_price";
    /// <summary>Invoice lines that received money in the period but are not attributed to a dentist.</summary>
    public const string Unattributed = "unattributed_payments";
    /// <summary>
    /// The employee recently moved from pay by work to pay by money received. Invoice lines are not linked to works, so money for a
    /// work already paid cannot be recognised if its invoice was issued after the change: a person has to check it.
    /// </summary>
    public const string BasisChanged = "basis_changed";
}

/// <summary>
/// Pure payroll arithmetic. The period is inclusive in clinic-local dates.
/// Work basis: each work is paid by the terms in force on its local date (one Work line per employee and terms, rounded once).
/// Payments basis: money received for attributed invoice lines, shared over the lines in proportion to their totals. It is
/// cumulative (all money up to the period end minus what other runs already counted), so later payments fall into later
/// periods, refunds subtract and nothing is counted twice. A payment counts only if the dentist was on the payments basis
/// both when the invoice was issued and when the payment was made.
/// Fixed amount: a monthly amount prorated by calendar days with cumulative rounding, so the parts of a month add up exactly.
/// </summary>
public static class PayrollCalculator
{
    private const int BasisChangeMonths = 3;

    public static PayrollCalculation Calculate(Guid runId, DateOnly start, DateOnly end, TimeZoneInfo zone,
        IReadOnlyCollection<PayrollStaff> staff, IReadOnlyCollection<PayTerms> terms, IReadOnlyCollection<PerformedWork> work,
        MoneyInput? money = null)
    {
        var people = staff.ToDictionary(s => s.UserId);
        // Only the newest version of each date is in force.
        var byUser = terms.GroupBy(t => t.UserId).ToDictionary(g => g.Key, g => g.GroupBy(t => t.EffectiveFrom)
            .Select(d => d.OrderByDescending(t => t.Version).First()).OrderByDescending(t => t.EffectiveFrom).ToList());
        PayTerms? InForce(Guid user, DateOnly date) => byUser.TryGetValue(user, out var list) ? list.FirstOrDefault(t => t.EffectiveFrom <= date) : null;
        DateOnly Local(DateTimeOffset at) => ClinicTime.LocalDate(at, zone);

        var inPeriod = work.Select(w => (Work: w, Date: Local(w.DoneAt))).Where(x => x.Date >= start && x.Date <= end).ToList();
        var lines = new List<PayrollLine>();
        var warnings = new List<PayrollWarning>();
        var shares = new List<PayrollMoneyShare>();

        var orphans = inPeriod.Count(x => x.Work.DoneById is null);
        if (orphans > 0) warnings.Add(new(PayrollWarningCodes.NoAuthor, null, null, orphans));

        var received = Received(money, start, end, byUser, InForce, Local, warnings);
        var authored = inPeriod.Where(x => x.Work.DoneById is not null).GroupBy(x => x.Work.DoneById!.Value).ToDictionary(g => g.Key, g => g.ToList());
        var ids = authored.Keys.Union(byUser.Keys).OrderBy(id => people.GetValueOrDefault(id)?.Name, StringComparer.Ordinal).ThenBy(id => id);
        foreach (var id in ids)
        {
            var person = people.GetValueOrDefault(id);
            var name = person?.Name ?? "?";
            // Work done while on the payments basis is paid through the money, never twice.
            var own = (authored.GetValueOrDefault(id) ?? []).Where(x => InForce(id, x.Date)?.Basis != PayBasis.Payments).ToList();
            var priced = own.Select(x => (x.Work.Price, Terms: InForce(id, x.Date))).ToList();

            foreach (var group in priced.Where(x => x.Terms is not null).GroupBy(x => x.Terms!).OrderBy(g => g.Key.EffectiveFrom))
                lines.Add(PayrollLine.Work(runId, id, name, group.Sum(x => x.Price), group.Key.Percent, group.Count()));

            var mine = received.Where(r => r.UserId == id).ToList();
            foreach (var group in mine.GroupBy(r => (r.Terms, Refund: r.Amount < 0)).OrderBy(g => g.Key.Terms.EffectiveFrom).ThenBy(g => g.Key.Refund))
                lines.Add(PayrollLine.FromReceipts(runId, id, name, group.Sum(r => r.Amount), group.Key.Terms.Percent, group.Count()));
            shares.AddRange(mine.GroupBy(r => r.LineId).OrderBy(g => g.Key)
                .Select(g => PayrollMoneyShare.Create(runId, g.Key, id, g.Sum(r => r.Amount))));

            if (mine.Any(r => r.Amount > 0) && MovedToMoney(byUser[id], start, end)) warnings.Add(new(PayrollWarningCodes.BasisChanged, id, name, mine.Count(r => r.Amount > 0)));

            var unpaid = priced.Count(x => x.Terms is null);
            if (unpaid > 0) warnings.Add(new(PayrollWarningCodes.NoRule, id, person?.Name, unpaid));
            var free = own.Count(x => x.Work.Price == 0);
            if (free > 0) warnings.Add(new(PayrollWarningCodes.NoPrice, id, person?.Name, free));
            var inactive = person is { IsActive: false };
            var workCount = own.Count + mine.Count;
            if (inactive && workCount > 0) warnings.Add(new(PayrollWarningCodes.InactiveUser, id, name, workCount));

            var fixedPart = FixedPart(start, end, date => InForce(id, date)?.FixedAmount ?? 0);
            if (fixedPart > 0 && person is not null)
            {
                if (inactive && workCount == 0) warnings.Add(new(PayrollWarningCodes.InactiveFixedSkipped, id, name, 0));
                else lines.Add(PayrollLine.Fixed(runId, id, name, fixedPart));
            }
        }
        return new PayrollCalculation(lines, warnings) { Shares = shares };
    }

    private static bool MovedToMoney(List<PayTerms> newestFirst, DateOnly start, DateOnly end) =>
        newestFirst.Zip(newestFirst.Skip(1)).Any(x => x.First.Basis == PayBasis.Payments && x.Second.Basis == PayBasis.Work
            && x.First.EffectiveFrom <= end && x.First.EffectiveFrom >= start.AddMonths(-BasisChangeMonths));

    /// <summary>
    /// The share of the monthly amounts that falls on [start, end]. A run of days [a, b] of a month with D days and one
    /// monthly amount F is worth round(F*b/D) - round(F*(a-1)/D), so any split of the month sums to the whole.
    /// </summary>
    public static decimal FixedPart(DateOnly start, DateOnly end, Func<DateOnly, decimal> monthlyOn)
    {
        var total = 0m;
        var from = start;
        while (from <= end)
        {
            var amount = monthlyOn(from);
            var days = DateTime.DaysInMonth(from.Year, from.Month);
            var to = from;
            while (to < end && to.Day < days && monthlyOn(to.AddDays(1)) == amount) to = to.AddDays(1);
            total += Money.Round(amount * to.Day / days) - Money.Round(amount * (from.Day - 1) / days);
            from = to.AddDays(1);
        }
        return total;
    }

    /// <summary>Splits an amount over weights so that the parts add up to it exactly (cumulative rounding).</summary>
    public static IReadOnlyList<decimal> Allocate(decimal amount, IReadOnlyList<decimal> weights)
    {
        var total = weights.Sum();
        var parts = new decimal[weights.Count];
        if (total <= 0) return parts;
        decimal running = 0, given = 0;
        for (var i = 0; i < weights.Count; i++)
        {
            running += weights[i];
            var upTo = Money.Round(amount * running / total);
            parts[i] = upTo - given;
            given = upTo;
        }
        return parts;
    }

    private sealed record Portion(Guid UserId, Guid LineId, PayTerms Terms, decimal Amount);

    private static List<Portion> Received(MoneyInput? money, DateOnly start, DateOnly end, Dictionary<Guid, List<PayTerms>> byUser,
        Func<Guid, DateOnly, PayTerms?> inForce, Func<DateTimeOffset, DateOnly> local, List<PayrollWarning> warnings)
    {
        var result = new List<Portion>();
        if (money is null) return result;
        var counted = money.Counted.ToLookup(c => c.LineId);
        var unattributed = 0;
        foreach (var invoice in money.Invoices)
        {
            var ordered = invoice.Lines.OrderBy(l => l.LineId).ToList();
            var weights = ordered.Select(l => l.Total).ToList();
            var inRange = invoice.Payments.Any(p => local(p.At) >= start && local(p.At) <= end);
            var issued = local(invoice.IssuedAt);
            for (var i = 0; i < ordered.Count; i++)
            {
                var line = ordered[i];
                if (line.DentistId is not { } dentist) { if (inRange) unattributed++; continue; }
                if (!byUser.TryGetValue(dentist, out var list) || !list.Any(t => t.Basis == PayBasis.Payments)) continue;
                var onMoney = inForce(dentist, issued)?.Basis == PayBasis.Payments;

                decimal UpTo(DateOnly date)
                {
                    if (!onMoney) return 0;
                    var net = invoice.Payments
                        .Where(p => local(p.At) <= date && inForce(dentist, local(p.OriginalAt))?.Basis == PayBasis.Payments)
                        .Sum(p => p.Signed);
                    return Allocate(Math.Min(net, weights.Sum()), weights)[i];
                }

                // The period is cut where the terms change, so that each part uses its own percent.
                var starts = list.Select(t => t.EffectiveFrom).Where(d => d > start && d <= end).Append(start).Order().ToList();
                var done = counted[line.LineId].Sum(c => c.Amount);
                var mayTake = counted[line.LineId].Where(c => c.UserId == dentist).Sum(c => c.Amount);
                var later = counted[line.LineId].Any(c => c.Later);
                for (var s = 0; s < starts.Count; s++)
                {
                    var upTo = UpTo(s + 1 < starts.Count ? starts[s + 1].AddDays(-1) : end);
                    var delta = upTo - done;
                    // Never take back from a dentist what was paid to another one, or what a later period counted.
                    if (delta < 0) delta = later ? 0 : Math.Max(delta, -Math.Max(mayTake, 0));
                    if (delta == 0) continue;
                    var at = inForce(dentist, starts[s]);
                    var rate = at?.Basis == PayBasis.Payments ? at : list.First(t => t.Basis == PayBasis.Payments);
                    result.Add(new(dentist, line.LineId, rate, delta));
                    done += delta;
                    mayTake += delta;
                }
            }
        }
        if (unattributed > 0 && byUser.Values.Any(l => l.Any(t => t.Basis == PayBasis.Payments)))
            warnings.Add(new(PayrollWarningCodes.Unattributed, null, null, unattributed));
        return result;
    }

    /// <summary>True when the stored calculated lines or money shares carry other figures than a fresh calculation. Names are ignored.</summary>
    public static bool Differs(IEnumerable<PayrollLine> stored, IEnumerable<PayrollLine> fresh)
    {
        static List<(Guid, PayrollLineKind, decimal, decimal, decimal, int)> Figures(IEnumerable<PayrollLine> lines) => lines
            .Where(l => IsCalculated(l.Kind))
            .Select(l => (l.UserId, l.Kind, l.Amount, l.BaseAmount ?? 0, l.Percent ?? 0, l.WorkCount ?? 0))
            .Order().ToList();
        return !Figures(stored).SequenceEqual(Figures(fresh));
    }

    public static bool Differs(IEnumerable<PayrollMoneyShare> stored, IEnumerable<PayrollMoneyShare> fresh)
    {
        static List<(Guid, Guid, decimal)> Figures(IEnumerable<PayrollMoneyShare> s) => s.Select(x => (x.InvoiceLineId, x.UserId, x.Amount)).Order().ToList();
        return !Figures(stored).SequenceEqual(Figures(fresh));
    }

    /// <summary>Lines the calculation owns; the others are entered by people and survive a recalculation.</summary>
    public static bool IsCalculated(PayrollLineKind kind) =>
        kind is PayrollLineKind.Work or PayrollLineKind.Fixed or PayrollLineKind.Received or PayrollLineKind.Refund;
}
