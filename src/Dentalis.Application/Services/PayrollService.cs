using Dentalis.Application.Abstractions;
using Dentalis.Application.Finance;
using Dentalis.Application.Scheduling;
using Dentalis.Contracts;
using Dentalis.Domain.Finance;
using Microsoft.EntityFrameworkCore;

namespace Dentalis.Application.Services;

/// <summary>
/// Salaries of dentists and staff from performed treatment-plan work and personal pay terms. Permissions are enforced at
/// the API edge. Payroll staff have no clinical access, so only totals leave this service. Every change of lines also
/// writes the run row, so the row version catches a race with posting.
/// </summary>
public sealed class PayrollService(IAppDbContext db, ITenantContext tenant, IUserDirectory users, IAuditWriter audit, TimeProvider clock)
{
    private const int MinYear = 2000, MaxYear = 2100;

    public async Task<IReadOnlyList<PayrollEmployeeDto>> EmployeesAsync(CancellationToken ct)
    {
        var zone = await ZoneAsync(ct);
        var today = ClinicTime.LocalDate(clock.GetUtcNow(), zone);
        var rules = await db.PayRules.AsNoTracking().OrderByDescending(r => r.EffectiveFrom).ThenByDescending(r => r.Version).ToListAsync(ct);
        var all = await users.ListAsync(tenant.RequireOrganization(), ct);
        return all.OrderByDescending(u => u.IsActive).ThenBy(u => u.FullName)
            .Select(u => Employee(u, rules.Where(r => r.UserId == u.Id).ToList(), today)).ToList();
    }

    public async Task<PayrollEmployeeDto> AddRuleAsync(PayRuleRequest r, CancellationToken ct)
    {
        new Validator().Check(r.EffectiveFrom.Year is >= MinYear and <= MaxYear, nameof(r.EffectiveFrom), "Invalid date.").ThrowIfInvalid();
        var user = await users.FindAsync(tenant.RequireOrganization(), r.UserId, ct) ?? throw new NotFoundException("Employee not found.");
        PayBasis basis = PayBasis.Work;
        new Validator().Check(r.Basis is null or nameof(PayBasis.Work) or nameof(PayBasis.Payments), nameof(r.Basis), "Work or Payments expected.")
            .Optional(r.Reason, nameof(r.Reason), 300).ThrowIfInvalid();
        if (r.Basis is not null) basis = Enum.Parse<PayBasis>(r.Basis);
        var version = (await db.PayRules.Where(x => x.UserId == r.UserId && x.EffectiveFrom == r.EffectiveFrom).MaxAsync(x => (int?)x.Version, ct) ?? 0) + 1;
        if (version > 1 && string.IsNullOrWhiteSpace(r.Reason))
            throw new ConflictException("Pay terms from this date already exist. State why they are replaced.", "payroll.rule_exists");
        var rule = Domain(() => PayRule.Create(r.UserId, r.EffectiveFrom, r.Percent, r.FixedAmount, RequireUser(), basis, version, r.Reason));
        db.PayRules.Add(rule);
        audit.Record("payroll.rule.created", nameof(PayRule), rule.Id.ToString());
        await db.SaveChangesAsync(ct);
        var rules = await db.PayRules.AsNoTracking().Where(x => x.UserId == r.UserId).OrderByDescending(x => x.EffectiveFrom).ThenByDescending(x => x.Version).ToListAsync(ct);
        return Employee(user, rules, ClinicTime.LocalDate(clock.GetUtcNow(), await ZoneAsync(ct)));
    }

    public async Task<IReadOnlyList<PayrollRunSummaryDto>> ListAsync(CancellationToken ct)
    {
        var runs = await db.PayrollRuns.AsNoTracking().OrderByDescending(r => r.PeriodStart).ThenByDescending(r => r.CreatedAt).Take(60).ToListAsync(ct);
        var ids = runs.Select(r => r.Id).ToList();
        var lines = (await db.PayrollLines.AsNoTracking().Where(l => ids.Contains(l.RunId)).ToListAsync(ct)).ToLookup(l => l.RunId);
        return runs.Select(r => new PayrollRunSummaryDto(r.Id, r.PeriodStart, r.PeriodEnd, r.Status.ToString(), lines[r.Id].Sum(l => l.Signed),
            lines[r.Id].Select(l => l.UserId).Distinct().Count(), r.CreatedAt, r.PostedAt)).ToList();
    }

    public async Task<PayrollRunDto> GetAsync(Guid id, CancellationToken ct)
    {
        var run = await db.PayrollRuns.AsNoTracking().SingleOrDefaultAsync(r => r.Id == id, ct) ?? throw new NotFoundException("Payroll not found.");
        return await ViewAsync(run, ct);
    }

    public async Task<PayrollRunDto> CreateAsync(PayrollRunRequest r, CancellationToken ct)
    {
        new Validator()
            .Check(r.PeriodStart.Year is >= MinYear and <= MaxYear, nameof(r.PeriodStart), "Invalid date.")
            .Check(r.PeriodEnd.Year is >= MinYear and <= MaxYear, nameof(r.PeriodEnd), "Invalid date.")
            .Optional(r.Note, nameof(r.Note), 500).ThrowIfInvalid();
        var run = Domain(() => PayrollRun.Create(r.PeriodStart, r.PeriodEnd, r.Note, RequireUser(), clock.GetUtcNow()));
        // Friendly message; the exclusion constraint is what actually guarantees it under concurrency.
        if (await db.PayrollRuns.AnyAsync(x => (x.Status == PayrollStatus.Draft || x.Status == PayrollStatus.Posted)
                && x.PeriodStart <= r.PeriodEnd && x.PeriodEnd >= r.PeriodStart, ct))
            throw new ConflictException("Another payroll already covers part of this period.", "payroll.overlap");
        var calculation = await CalculateAsync(run, ct);

        await using var tx = await db.BeginTransactionAsync(ct);
        db.PayrollRuns.Add(run);
        audit.Record("payroll.run.created", nameof(PayrollRun), run.Id.ToString());
        await db.SaveChangesAsync(ct); // the run first: lines are accepted only for a stored draft
        db.PayrollLines.AddRange(calculation.Lines);
        db.PayrollMoneyShares.AddRange(calculation.Shares);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return await ViewAsync(run, ct);
    }

    public async Task<PayrollRunDto> RecalculateAsync(Guid id, CancellationToken ct)
    {
        var run = await LoadDraftAsync(id, ct);
        var at = clock.GetUtcNow(); // taken before the data is read: CalculatedAt never claims more than was seen
        var calculation = await CalculateAsync(run, ct);
        var old = await db.PayrollLines.Where(l => l.RunId == id && (l.Kind == PayrollLineKind.Work || l.Kind == PayrollLineKind.Fixed
            || l.Kind == PayrollLineKind.Received || l.Kind == PayrollLineKind.Refund)).ToListAsync(ct);
        db.PayrollLines.RemoveRange(old);
        db.PayrollMoneyShares.RemoveRange(await db.PayrollMoneyShares.Where(s => s.RunId == id).ToListAsync(ct));
        db.PayrollLines.AddRange(calculation.Lines);
        db.PayrollMoneyShares.AddRange(calculation.Shares);
        Domain(() => run.MarkCalculated(at), "payroll.not_draft");
        return await SaveRunAsync(run, "payroll.run.recalculated", ct);
    }

    public async Task<PayrollRunDto> AddAdjustmentAsync(Guid id, PayrollAdjustmentRequest r, CancellationToken ct)
    {
        new Validator()
            .Check(r.Kind is nameof(PayrollLineKind.Bonus) or nameof(PayrollLineKind.Deduction) or nameof(PayrollLineKind.ManualWork), nameof(r.Kind), "Bonus, Deduction or ManualWork expected.")
            .Required(r.Note, nameof(r.Note), 300).ThrowIfInvalid();
        var run = await LoadDraftAsync(id, ct);
        var user = await users.FindAsync(tenant.RequireOrganization(), r.UserId, ct) ?? throw new NotFoundException("Employee not found.");
        var kind = Enum.Parse<PayrollLineKind>(r.Kind);
        var line = kind == PayrollLineKind.ManualWork
            ? await ManualWorkAsync(run, user, r, ct)
            : Domain(() => PayrollLine.Adjustment(run.Id, user.Id, user.FullName, kind, r.Amount, r.Note, RequireUser()));
        db.PayrollLines.Add(line);
        return await SaveRunAsync(run, "payroll.adjustment.added", ct);
    }

    public async Task<PayrollRunDto> RemoveAdjustmentAsync(Guid id, Guid lineId, CancellationToken ct)
    {
        var run = await LoadDraftAsync(id, ct);
        var line = await db.PayrollLines.SingleOrDefaultAsync(l => l.Id == lineId && l.RunId == id
            && (l.Kind == PayrollLineKind.Bonus || l.Kind == PayrollLineKind.Deduction || l.Kind == PayrollLineKind.ManualWork), ct) ?? throw new NotFoundException("Adjustment not found.");
        db.PayrollLines.Remove(line);
        return await SaveRunAsync(run, "payroll.adjustment.removed", ct);
    }

    public async Task<PayrollRunDto> PostAsync(Guid id, CancellationToken ct)
    {
        var run = await LoadDraftAsync(id, ct);
        var zone = await ZoneAsync(ct);
        var lines = await db.PayrollLines.AsNoTracking().Where(l => l.RunId == id).ToListAsync(ct);
        var fresh = await CalculateAsync(run, ct);
        var blocked = BlockedReason(run, lines,
            PayrollCalculator.Differs(lines, fresh.Lines) || PayrollCalculator.Differs(await SharesAsync(id, ct), fresh.Shares), zone);
        if (blocked is not null)
            throw new ConflictException(blocked switch
            {
                "period_not_ended" => "The period has not ended yet.",
                "recalculate_needed" => "Recalculate the payroll after the period has ended, then post it.",
                "stale" => "The figures are out of date. Recalculate, check them and post again.",
                "negative_total" => "A deduction exceeds the pay of an employee.",
                "not_draft" => "Only a draft payroll can be posted.",
                _ => "There is nothing to post.",
            }, "payroll." + blocked);
        Domain(() => run.Post(ClinicTime.LocalDate(run.CalculatedAt, zone), RequireUser(), clock.GetUtcNow()), "payroll.recalculate_needed");
        return await SaveRunAsync(run, "payroll.run.posted", ct);
    }

    public async Task<PayrollRunDto> ReverseAsync(Guid id, PayrollReasonRequest r, CancellationToken ct)
    {
        new Validator().Required(r.Reason, nameof(r.Reason), 500).ThrowIfInvalid();
        var run = await LoadAsync(id, ct);
        Domain(() => run.Reverse(r.Reason, RequireUser(), clock.GetUtcNow()), "payroll.not_posted");
        return await SaveRunAsync(run, "payroll.run.reversed", ct);
    }

    public async Task<PayrollRunDto> DiscardAsync(Guid id, PayrollReasonRequest r, CancellationToken ct)
    {
        new Validator().Required(r.Reason, nameof(r.Reason), 500).ThrowIfInvalid();
        var run = await LoadAsync(id, ct);
        Domain(() => run.Discard(r.Reason, RequireUser(), clock.GetUtcNow()), "payroll.not_draft");
        return await SaveRunAsync(run, "payroll.run.discarded", ct);
    }

    private const int MaxInvoices = 200;

    /// <summary>Invoices that received money in the period, for stating which dentist each line belongs to.</summary>
    public async Task<PayAttributionsDto> AttributionsAsync(DateOnly from, DateOnly to, CancellationToken ct)
    {
        new Validator().Check(from.Year is >= MinYear and <= MaxYear && to >= from && to.DayNumber - from.DayNumber <= 92, nameof(to), "Invalid period.").ThrowIfInvalid();
        var zone = await ZoneAsync(ct);
        var start = ClinicTime.CalendarDay(from, zone).Start;
        var end = ClinicTime.CalendarDay(to, zone).End;
        var paid = db.Payments.AsNoTracking().Where(p => p.CreatedAt >= start && p.CreatedAt < end);
        var invoices = await db.Invoices.AsNoTracking().Where(i => paid.Any(p => p.InvoiceId == i.Id))
            .OrderByDescending(i => i.CreatedAt).Take(MaxInvoices + 1).ToListAsync(ct);
        var truncated = invoices.Count > MaxInvoices;
        if (truncated) invoices.RemoveAt(invoices.Count - 1);
        var ids = invoices.Select(i => i.Id).ToList();
        var lines = await db.InvoiceLines.AsNoTracking().Where(l => ids.Contains(l.InvoiceId)).ToListAsync(ct);
        var payments = await paid.Where(p => ids.Contains(p.InvoiceId)).ToListAsync(ct);
        var lineIds = lines.Select(l => l.Id).ToList();
        var current = Latest(await db.PaymentAttributions.AsNoTracking().Where(a => lineIds.Contains(a.InvoiceLineId)).ToListAsync(ct));
        var dentists = (await users.ListAsync(tenant.RequireOrganization(), ct)).Where(DentistRule.IsBookable)
            .OrderBy(u => u.FullName).Select(u => new PayDentistDto(u.Id, u.FullName)).ToList();
        return new PayAttributionsDto(dentists, invoices.Select(i => new PayAttributionInvoiceDto(i.Id, i.Number.ToString(),
            payments.Where(p => p.InvoiceId == i.Id).Sum(Signed),
            lines.Where(l => l.InvoiceId == i.Id).OrderBy(l => l.Id).Select(l => new PayAttributionLineDto(l.Id, l.Description, l.Total,
                current.GetValueOrDefault(l.Id)?.DentistId, current.GetValueOrDefault(l.Id)?.Version ?? 0)).ToList())).ToList(), truncated);
    }

    public async Task AttributeAsync(PayAttributionRequest r, CancellationToken ct)
    {
        new Validator().Optional(r.Reason, nameof(r.Reason), 300).ThrowIfInvalid();
        if (!await db.InvoiceLines.AnyAsync(l => l.Id == r.InvoiceLineId, ct)) throw new NotFoundException("Invoice line not found.");
        if (r.DentistId is { } dentist)
        {
            var user = await users.FindAsync(tenant.RequireOrganization(), dentist, ct);
            if (user is null || !DentistRule.IsBookable(user)) throw new NotFoundException("Dentist not found.");
        }
        var last = await db.PaymentAttributions.AsNoTracking().Where(a => a.InvoiceLineId == r.InvoiceLineId)
            .OrderByDescending(a => a.Version).FirstOrDefaultAsync(ct);
        if (last?.DentistId == r.DentistId) return;
        if (last is not null && string.IsNullOrWhiteSpace(r.Reason))
            throw new ConflictException("State why the dentist is changed.", "payroll.reason_required");
        var row = Domain(() => PaymentAttribution.Create(r.InvoiceLineId, r.DentistId, (last?.Version ?? 0) + 1, r.Reason, RequireUser()));
        db.PaymentAttributions.Add(row);
        audit.Record("payroll.attribution.set", nameof(PaymentAttribution), row.Id.ToString());
        await db.SaveChangesAsync(ct);
    }

    private static Dictionary<Guid, PaymentAttribution> Latest(IEnumerable<PaymentAttribution> rows) =>
        rows.GroupBy(a => a.InvoiceLineId).ToDictionary(g => g.Key, g => g.OrderByDescending(a => a.Version).First());

    private static decimal Signed(Payment p) => p.Kind == PaymentKind.Reversal ? -p.Amount : p.Amount;

    /// <summary>Money data of the payments basis; loaded only when somebody is paid that way.</summary>
    private async Task<MoneyInput> MoneyAsync(PayrollRun run, DateTimeOffset from, DateTimeOffset to, CancellationToken ct)
    {
        var attributed = Latest(await db.PaymentAttributions.AsNoTracking().ToListAsync(ct))
            .Where(a => a.Value.DentistId is not null).ToDictionary(a => a.Key, a => a.Value.DentistId!.Value);
        var attributedIds = attributed.Keys.ToList();
        var invoiceIds = await db.InvoiceLines.AsNoTracking().Where(l => attributedIds.Contains(l.Id)).Select(l => l.InvoiceId)
            .Union(db.Payments.AsNoTracking().Where(p => p.CreatedAt >= from && p.CreatedAt < to).Select(p => p.InvoiceId))
            .ToListAsync(ct);
        var invoices = await db.Invoices.AsNoTracking().Where(i => invoiceIds.Contains(i.Id))
            .Select(i => new { i.Id, i.IssuedAt, i.CreatedAt }).ToListAsync(ct);
        var lines = (await db.InvoiceLines.AsNoTracking().Where(l => invoiceIds.Contains(l.InvoiceId)).ToListAsync(ct)).ToLookup(l => l.InvoiceId);
        var payments = await db.Payments.AsNoTracking().Where(p => invoiceIds.Contains(p.InvoiceId) && p.CreatedAt < to).ToListAsync(ct);
        var paidAt = payments.ToDictionary(p => p.Id, p => p.CreatedAt);
        var byInvoice = payments.ToLookup(p => p.InvoiceId);
        var money = invoices.Select(i => new InvoiceMoney(i.IssuedAt ?? i.CreatedAt,
            lines[i.Id].Select(l => new MoneyLine(l.Id, l.Total, attributed.TryGetValue(l.Id, out var d) ? d : null)).ToList(),
            byInvoice[i.Id].Select(p => new ReceivedPayment(p.CreatedAt, Signed(p),
                p.ReversesPaymentId is { } original && paidAt.TryGetValue(original, out var at) ? at : p.CreatedAt)).ToList())).ToList();

        var others = db.PayrollRuns.AsNoTracking().Where(r => r.Id != run.Id && (r.Status == PayrollStatus.Draft || r.Status == PayrollStatus.Posted));
        var end = run.PeriodEnd;
        var counted = await db.PayrollMoneyShares.AsNoTracking()
            .Join(others, s => s.RunId, r => r.Id, (s, r) => new { s.InvoiceLineId, s.UserId, s.Amount, r.PeriodStart }).ToListAsync(ct);
        return new MoneyInput(money, counted.Select(c => new CountedShare(c.InvoiceLineId, c.UserId, c.Amount, c.PeriodStart > end)).ToList());
    }

    private async Task<PayrollRun> LoadAsync(Guid id, CancellationToken ct) =>
        await db.PayrollRuns.SingleOrDefaultAsync(r => r.Id == id, ct) ?? throw new NotFoundException("Payroll not found.");

    private async Task<PayrollRun> LoadDraftAsync(Guid id, CancellationToken ct)
    {
        var run = await LoadAsync(id, ct);
        Domain(run.EnsureDraft, "payroll.not_draft");
        return run;
    }

    /// <summary>One save: the line changes and the run row succeed or fail together.</summary>
    private async Task<PayrollRunDto> SaveRunAsync(PayrollRun run, string action, CancellationToken ct)
    {
        run.UpdatedAt = clock.GetUtcNow();
        audit.Record(action, nameof(PayrollRun), run.Id.ToString());
        try { await db.SaveChangesAsync(ct); }
        catch (InvalidOperationException e) when (e.Message.StartsWith("Lines of", StringComparison.Ordinal))
        { throw new ConflictException("The payroll was changed by another user. Reload and retry.", "payroll.changed"); }
        return await ViewAsync(run, ct);
    }

    private async Task<PayrollCalculation> CalculateAsync(PayrollRun run, CancellationToken ct)
    {
        var zone = await ZoneAsync(ct);
        var from = ClinicTime.CalendarDay(run.PeriodStart, zone).Start;
        var to = ClinicTime.CalendarDay(run.PeriodEnd, zone).End;
        var work = await db.TreatmentPlanItems.AsNoTracking().Where(i => i.DoneAt >= from && i.DoneAt < to)
            .Select(i => new PerformedWork(i.DoneById, i.DoneAt!.Value, i.Price)).ToListAsync(ct);
        var end = run.PeriodEnd;
        var terms = await db.PayRules.AsNoTracking().Where(r => r.EffectiveFrom <= end)
            .Select(r => new PayTerms(r.Id, r.UserId, r.EffectiveFrom, r.Percent, r.FixedAmount, r.Basis, r.Version)).ToListAsync(ct);
        var staff = (await users.ListAsync(tenant.RequireOrganization(), ct)).Select(u => new PayrollStaff(u.Id, u.FullName, u.IsActive)).ToList();
        var money = terms.Any(t => t.Basis == PayBasis.Payments) ? await MoneyAsync(run, from, to, ct) : null;
        return PayrollCalculator.Calculate(run.Id, run.PeriodStart, run.PeriodEnd, zone, staff, terms, work, money);
    }

    private async Task<List<PayrollMoneyShare>> SharesAsync(Guid runId, CancellationToken ct) =>
        await db.PayrollMoneyShares.AsNoTracking().Where(s => s.RunId == runId).ToListAsync(ct);

    private async Task<PayrollLine> ManualWorkAsync(PayrollRun run, UserRecord user, PayrollAdjustmentRequest r, CancellationToken ct)
    {
        var date = r.WorkDate ?? run.PeriodEnd;
        new Validator().Check(date >= run.PeriodStart && date <= run.PeriodEnd, nameof(r.WorkDate), "The date must be inside the period.").ThrowIfInvalid();
        var rule = await db.PayRules.AsNoTracking().Where(x => x.UserId == user.Id && x.EffectiveFrom <= date)
            .OrderByDescending(x => x.EffectiveFrom).ThenByDescending(x => x.Version).FirstOrDefaultAsync(ct)
            ?? throw new ConflictException("The employee has no pay terms on this date.", "payroll.no_rule");
        if (rule.Basis == PayBasis.Payments)
            throw new ConflictException("This employee is paid from money received; attribute the invoice instead.", "payroll.manual_work_basis");
        return Domain(() => PayrollLine.ManualWork(run.Id, user.Id, user.FullName, r.Amount, rule.Percent, r.Note, RequireUser()));
    }

    private string? BlockedReason(PayrollRun run, IReadOnlyCollection<PayrollLine> lines, bool stale, TimeZoneInfo zone)
    {
        if (run.Status != PayrollStatus.Draft) return "not_draft";
        if (ClinicTime.LocalDate(clock.GetUtcNow(), zone) <= run.PeriodEnd) return "period_not_ended";
        if (ClinicTime.LocalDate(run.CalculatedAt, zone) <= run.PeriodEnd) return "recalculate_needed";
        if (stale) return "stale";
        if (lines.Count == 0) return "empty";
        return lines.GroupBy(l => l.UserId).Any(g => g.Sum(l => l.Signed) < 0) ? "negative_total" : null;
    }

    private async Task<PayrollRunDto> ViewAsync(PayrollRun run, CancellationToken ct)
    {
        var zone = await ZoneAsync(ct);
        var lines = await db.PayrollLines.AsNoTracking().Where(l => l.RunId == run.Id).ToListAsync(ct);
        // Staleness and warnings describe what can still be changed, so only a draft has them.
        var fresh = run.Status == PayrollStatus.Draft ? await CalculateAsync(run, ct) : null;
        var stale = fresh is not null && (PayrollCalculator.Differs(lines, fresh.Lines) || PayrollCalculator.Differs(await SharesAsync(run.Id, ct), fresh.Shares));
        var blocked = BlockedReason(run, lines, stale, zone);

        var names = (run.PostedById, run.ClosedById) is (null, null)
            ? new Dictionary<Guid, string>()
            : (await users.ListAsync(tenant.RequireOrganization(), ct)).ToDictionary(u => u.Id, u => u.FullName);
        string? NameOf(Guid? id) => id is { } v ? names.GetValueOrDefault(v) : null;

        var employees = lines.GroupBy(l => l.UserId).Select(g =>
        {
            var own = g.OrderBy(l => l.Kind).ThenBy(l => l.CreatedAt).ThenBy(l => l.Percent).ToList();
            return new PayrollEmployeePayDto(g.Key, own[0].EmployeeName, own.Sum(l => l.Signed),
                own.Select(l => new PayrollLineDto(l.Id, l.Kind.ToString(), l.Amount, l.BaseAmount, l.Percent, l.WorkCount, l.Note)).ToList());
        }).OrderBy(e => e.Name).ThenBy(e => e.UserId).ToList();

        return new PayrollRunDto(run.Id, run.PeriodStart, run.PeriodEnd, run.Status.ToString(), run.Note, run.CalculatedAt,
            blocked is null, blocked, stale, run.PostedAt, NameOf(run.PostedById), run.ClosedAt, NameOf(run.ClosedById), run.CloseReason,
            employees.Sum(e => e.Total),
            fresh?.Warnings.Select(w => new PayrollWarningDto(w.Code, w.UserId, w.Name, w.Count)).ToList() ?? [],
            employees);
    }

    private static PayrollEmployeeDto Employee(UserRecord u, IReadOnlyList<PayRule> newestFirst, DateOnly today)
    {
        PayRuleDto Map(PayRule r) => new(r.EffectiveFrom, r.Percent, r.FixedAmount, r.Basis.ToString(), r.Version, r.Reason, r.CreatedAt,
            newestFirst.Any(o => o.EffectiveFrom == r.EffectiveFrom && o.Version > r.Version));
        var current = newestFirst.FirstOrDefault(r => r.EffectiveFrom <= today); // newest version comes first
        return new PayrollEmployeeDto(u.Id, u.FullName, u.Roles, u.IsActive, current is null ? null : Map(current), newestFirst.Select(Map).ToList());
    }

    private async Task<TimeZoneInfo> ZoneAsync(CancellationToken ct)
    {
        var id = await db.Organizations.AsNoTracking().Select(o => o.TimeZoneId).SingleOrDefaultAsync(ct) ?? throw new NotFoundException();
        return TimeZoneInfo.FindSystemTimeZoneById(id);
    }

    private Guid RequireUser() => tenant.UserId ?? throw new ForbiddenException("No user in context.");

    private static void Domain(Action action, string code) => Domain<object?>(() => { action(); return null; }, code);
    private static T Domain<T>(Func<T> func, string? code = null)
    {
        try { return func(); }
        catch (InvalidOperationException ex) { throw new ConflictException(ex.Message, code); }
        catch (ArgumentException ex) { throw new ValidationFailedException(new Dictionary<string, string[]> { [ex.ParamName ?? "request"] = [ex.Message] }); }
    }
}
