using Dentalis.Application.Export;
using Dentalis.Application.Abstractions;
using Dentalis.Contracts;
using Dentalis.Domain.Finance;
using Microsoft.EntityFrameworkCore;

namespace Dentalis.Application.Services;

/// <summary>
/// Cash desk: one open shift per organisation. Expected cash = opening float + cash payments - cash reversals - cash expenses
/// recorded while the shift was open. A closed shift is immutable; expenses are voided (never deleted) with a reason.
/// </summary>
public sealed class CashService(IAppDbContext db, ITenantContext tenant, IAuditWriter audit, TimeProvider clock)
{
    public async Task<IReadOnlyList<CashShiftDto>> ListAsync(CancellationToken ct)
    {
        var rows = await db.CashShifts.AsNoTracking().OrderByDescending(s => s.OpenedAt).Take(60).ToListAsync(ct);
        var result = new List<CashShiftDto>();
        foreach (var s in rows) result.Add(await MapAsync(s, ct));
        return result;
    }

    public async Task<CashShiftDto?> CurrentAsync(CancellationToken ct)
    {
        var s = await db.CashShifts.AsNoTracking().SingleOrDefaultAsync(x => x.ClosedAt == null, ct);
        return s is null ? null : await MapAsync(s, ct);
    }

    public async Task<CashShiftDto> OpenAsync(OpenShiftRequest r, CancellationToken ct)
    {
        var user = RequireUser();
        if (await db.CashShifts.AnyAsync(x => x.ClosedAt == null, ct)) throw new ConflictException("A cash shift is already open.");
        var s = Run(() => CashShift.Open(user, r.OpeningAmount, clock.GetUtcNow()), nameof(r.OpeningAmount));
        db.CashShifts.Add(s);
        audit.Record("cash.shift.opened", nameof(CashShift), s.Id.ToString());
        await SaveAsync(ct);
        return await MapAsync(s, ct);
    }

    public async Task<CashShiftDto> CloseAsync(CloseShiftRequest r, CancellationToken ct)
    {
        var user = RequireUser();
        new Validator().Optional(r.Note, nameof(r.Note), 500).ThrowIfInvalid();
        var s = await db.CashShifts.SingleOrDefaultAsync(x => x.ClosedAt == null, ct) ?? throw new ConflictException("No cash shift is open.");
        var now = clock.GetUtcNow();
        var (cashIn, cashOut) = await TotalsAsync(s, now, ct);
        var expected = s.OpeningAmount + cashIn - cashOut;
        Run(() => { s.Close(user, expected, r.CountedAmount, r.Note, now); return 0; }, nameof(r.CountedAmount));
        audit.Record("cash.shift.closed", nameof(CashShift), s.Id.ToString());
        await SaveAsync(ct);
        return await MapAsync(s, ct);
    }

    /// <summary>Z-report of one shift as .xlsx: summary sheet + expenses sheet.</summary>
    public async Task<byte[]> ZReportXlsxAsync(Guid shiftId, CancellationToken ct)
    {
        var shift = await db.CashShifts.AsNoTracking().SingleOrDefaultAsync(x => x.Id == shiftId, ct) ?? throw new NotFoundException("Cash shift not found.");
        var d = await MapAsync(shift, ct);
        var expenses = await db.Expenses.AsNoTracking().Where(e => e.ShiftId == shiftId).OrderBy(e => e.SpentAt).ToListAsync(ct);
        audit.Record("cash.shift.exported", nameof(CashShift), shiftId.ToString());
        await db.SaveChangesAsync(ct);
        return new XlsxWriter()
            .AddSheet("Z-report", [
                ["Shift", shift.Id.ToString()], ["Opened", d.OpenedAt], ["Closed", d.ClosedAt], ["Opening amount", d.OpeningAmount],
                ["Cash in (cash payments)", d.CashIn], ["Cash out (reversals + expenses)", d.CashOut],
                ["Expected", d.ExpectedAmount], ["Counted", d.CountedAmount], ["Difference", d.Difference], ["Note", d.Note]])
            .AddSheet("Expenses", [["Time", "Category", "Method", "Amount", "Description", "Voided", "Void reason"],
                .. expenses.Select(e => (object?[])[e.SpentAt, e.Category.ToString(), e.Method.ToString(), e.Amount, e.Description, e.VoidedAt is null ? "no" : "yes", e.VoidReason])])
            .ToArray();
    }

    public async Task<IReadOnlyList<ExpenseDto>> ExpensesAsync(DateTimeOffset? from, DateTimeOffset? to, CancellationToken ct)
    {
        var q = db.Expenses.AsNoTracking().AsQueryable();
        if (from is { } f) q = q.Where(e => e.SpentAt >= f);
        if (to is { } t) q = q.Where(e => e.SpentAt < t);
        return (await q.OrderByDescending(e => e.SpentAt).Take(500).ToListAsync(ct)).Select(Map).ToList();
    }

    public async Task<ExpenseDto> AddExpenseAsync(ExpenseInput r, CancellationToken ct)
    {
        var user = RequireUser();
        new Validator()
            .Check(Enum.TryParse<ExpenseCategory>(r.Category, true, out _), nameof(r.Category), "Invalid value.")
            .Check(Enum.TryParse<PaymentMethod>(r.Method, true, out _), nameof(r.Method), "Invalid value.")
            .Required(r.Description, nameof(r.Description), 300).ThrowIfInvalid();
        var method = Enum.Parse<PaymentMethod>(r.Method, true);
        Guid? shiftId = null;
        if (method == PaymentMethod.Cash)
        {
            var open = await db.CashShifts.AsNoTracking().SingleOrDefaultAsync(x => x.ClosedAt == null, ct)
                ?? throw new ConflictException("A cash expense requires an open cash shift.");
            shiftId = open.Id;
        }
        var e = Run(() => Expense.Create(Enum.Parse<ExpenseCategory>(r.Category, true), r.Amount, method, r.SpentAt ?? clock.GetUtcNow(), r.Description, user, shiftId), nameof(r.Amount));
        db.Expenses.Add(e);
        audit.Record("cash.expense.recorded", nameof(Expense), e.Id.ToString());
        await SaveAsync(ct);
        return Map(e);
    }

    public async Task<ExpenseDto> VoidExpenseAsync(Guid id, string reason, CancellationToken ct)
    {
        var user = RequireUser();
        new Validator().Required(reason, nameof(reason), 500).ThrowIfInvalid();
        var e = await db.Expenses.SingleOrDefaultAsync(x => x.Id == id, ct) ?? throw new NotFoundException();
        // A cash expense of a closed shift is part of a reconciled count; correct it in the open shift instead.
        if (e.ShiftId is { } sid && await db.CashShifts.AnyAsync(s => s.Id == sid && s.ClosedAt != null, ct))
            throw new ConflictException("The expense belongs to a closed cash shift.");
        try { e.Void(user, reason, clock.GetUtcNow()); } catch (InvalidOperationException ex) { throw new ConflictException(ex.Message); }
        audit.Record("cash.expense.voided", nameof(Expense), id.ToString());
        await SaveAsync(ct);
        return Map(e);
    }

    private async Task<(decimal In, decimal Out)> TotalsAsync(CashShift s, DateTimeOffset now, CancellationToken ct)
    {
        var end = s.ClosedAt ?? now;
        var pay = await db.Payments.AsNoTracking()
            .Where(p => p.Method == PaymentMethod.Cash && p.CreatedAt >= s.OpenedAt && p.CreatedAt <= end)
            .Select(p => new { p.Kind, p.Amount }).ToListAsync(ct);
        var cashIn = pay.Where(p => p.Kind == PaymentKind.Payment).Sum(p => p.Amount);
        var reversed = pay.Where(p => p.Kind == PaymentKind.Reversal).Sum(p => p.Amount);
        var spent = await db.Expenses.AsNoTracking().Where(e => e.ShiftId == s.Id && e.VoidedAt == null).Select(e => e.Amount).ToListAsync(ct);
        return (cashIn, reversed + spent.Sum());
    }

    private async Task<CashShiftDto> MapAsync(CashShift s, CancellationToken ct)
    {
        var (cashIn, cashOut) = await TotalsAsync(s, clock.GetUtcNow(), ct);
        var expected = s.ExpectedAmount ?? s.OpeningAmount + cashIn - cashOut;
        return new CashShiftDto(s.Id, s.OpenedById, s.OpenedAt, s.OpeningAmount, s.ClosedAt, expected, s.CountedAmount,
            s.CountedAmount is { } c ? c - expected : null, cashIn, cashOut, s.Note);
    }

    private static ExpenseDto Map(Expense e) => new(e.Id, e.Category.ToString(), e.Amount, e.Method.ToString(), e.SpentAt, e.Description, e.RecordedById, e.ShiftId, e.VoidedAt is not null, e.VoidReason);

    private async Task SaveAsync(CancellationToken ct)
    {
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateConcurrencyException) { throw new ConflictException("The cash shift was changed concurrently."); }
    }

    private Guid RequireUser() => tenant.UserId ?? throw new ForbiddenException("No user in context.");

    private static T Run<T>(Func<T> f, string field)
    {
        try { return f(); }
        catch (ArgumentException e) { throw new ValidationFailedException(new Dictionary<string, string[]> { [field] = [e.Message] }); }
    }
}
