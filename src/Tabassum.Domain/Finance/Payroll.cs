using Tabassum.Domain.Common;

namespace Tabassum.Domain.Finance;

public enum PayrollStatus { Draft = 0, Posted = 1, Reversed = 2, Discarded = 3 }
public enum PayrollLineKind { Work = 0, Fixed = 1, Bonus = 2, Deduction = 3, ManualWork = 4, Received = 5, Refund = 6 }

/// <summary>What the percent is taken from: performed treatment-plan work, or money received for attributed invoice lines.</summary>
public enum PayBasis { Work = 0, Payments = 1 }

/// <summary>
/// Pay terms of one employee from a date on. Append-only: a mistake is corrected by a new version for the same date with a
/// reason; the highest version wins and the older ones stay visible.
/// </summary>
public sealed class PayRule : Entity, ITenantOwned
{
    public Guid OrganizationId { get; set; }
    public Guid UserId { get; private set; }
    public DateOnly EffectiveFrom { get; private set; }
    /// <summary>Share of the price of performed treatment-plan work, 0-100.</summary>
    public decimal Percent { get; private set; }
    /// <summary>Fixed amount per calendar month, prorated by days, so a month split over several runs is paid exactly once.</summary>
    public decimal FixedAmount { get; private set; }
    public Guid CreatedById { get; private set; }

    public PayBasis Basis { get; private set; }
    public int Version { get; private set; } = 1;
    /// <summary>Why an earlier version for the same date was replaced.</summary>
    public string? Reason { get; private set; }

    public static PayRule Create(Guid userId, DateOnly effectiveFrom, decimal percent, decimal fixedAmount, Guid by,
        PayBasis basis = PayBasis.Work, int version = 1, string? reason = null)
    {
        if (percent is < 0 or > 100 || decimal.Round(percent, 2) != percent) throw new ArgumentException("Between 0 and 100, two decimals.", nameof(percent));
        if (fixedAmount is < 0 or > 9_999_999_999m || decimal.Round(fixedAmount, 2) != fixedAmount) throw new ArgumentException("Must be a non-negative amount with two decimals.", nameof(fixedAmount));
        if (!Enum.IsDefined(basis)) throw new ArgumentException("Unknown basis.", nameof(basis));
        if (version < 1) throw new ArgumentException("Invalid version.", nameof(version));
        if (version > 1 && string.IsNullOrWhiteSpace(reason)) throw new ArgumentException("A reason is required to replace pay terms.", nameof(reason));
        if (reason is { Length: > 300 }) throw new ArgumentException("Reason is too long (max 300).", nameof(reason));
        return new PayRule
        {
            UserId = userId, EffectiveFrom = effectiveFrom, Percent = percent, FixedAmount = fixedAmount, CreatedById = by,
            Basis = basis, Version = version, Reason = string.IsNullOrWhiteSpace(reason) ? null : reason.Trim(),
        };
    }
}

/// <summary>
/// Payroll for a period (both dates inclusive, clinic calendar). Draft -> Posted -> Reversed, or Draft -> Discarded.
/// Active runs never overlap (exclusion constraint), so no work or fixed amount is paid twice. Posted runs are immutable except for the reversal.
/// </summary>
public sealed class PayrollRun : Entity, ITenantOwned
{
    public Guid OrganizationId { get; set; }
    public DateOnly PeriodStart { get; private set; }
    public DateOnly PeriodEnd { get; private set; }
    public PayrollStatus Status { get; private set; } = PayrollStatus.Draft;
    public string? Note { get; private set; }
    public Guid CreatedById { get; private set; }
    public DateTimeOffset CalculatedAt { get; private set; }
    public DateTimeOffset? PostedAt { get; private set; }
    public Guid? PostedById { get; private set; }
    public DateTimeOffset? ClosedAt { get; private set; }
    public Guid? ClosedById { get; private set; }
    /// <summary>Why the run was reversed or discarded.</summary>
    public string? CloseReason { get; private set; }

    public static PayrollRun Create(DateOnly start, DateOnly end, string? note, Guid by, DateTimeOffset at)
    {
        if (end < start || end.DayNumber - start.DayNumber > 92) throw new ArgumentException("The period must be 1 to 93 days.", nameof(end));
        if (note is { Length: > 500 }) throw new ArgumentException("Note is too long (max 500).", nameof(note));
        return new PayrollRun { PeriodStart = start, PeriodEnd = end, Note = string.IsNullOrWhiteSpace(note) ? null : note.Trim(), CreatedById = by, CalculatedAt = at };
    }

    public void EnsureDraft()
    {
        if (Status != PayrollStatus.Draft) throw new InvalidOperationException("Only a draft payroll can be changed.");
    }

    public void MarkCalculated(DateTimeOffset at) { EnsureDraft(); CalculatedAt = at; }

    /// <param name="calculatedOn">Clinic-local date of <see cref="CalculatedAt"/>: figures taken before the period ended are incomplete.</param>
    public void Post(DateOnly calculatedOn, Guid by, DateTimeOffset at)
    {
        EnsureDraft();
        if (calculatedOn <= PeriodEnd) throw new InvalidOperationException("Recalculate the payroll after the period has ended, then post it.");
        Status = PayrollStatus.Posted; PostedAt = at; PostedById = by;
    }

    public void Reverse(string reason, Guid by, DateTimeOffset at)
    {
        if (Status != PayrollStatus.Posted) throw new InvalidOperationException("Only a posted payroll can be reversed.");
        Close(PayrollStatus.Reversed, reason, by, at);
    }

    public void Discard(string reason, Guid by, DateTimeOffset at) { EnsureDraft(); Close(PayrollStatus.Discarded, reason, by, at); }

    private void Close(PayrollStatus status, string reason, Guid by, DateTimeOffset at)
    {
        if (string.IsNullOrWhiteSpace(reason) || reason.Trim().Length > 500) throw new ArgumentException("A reason is required (max 500).", nameof(reason));
        Status = status; CloseReason = reason.Trim(); ClosedById = by; ClosedAt = at;
    }
}

/// <summary>
/// One explainable component of an employee's pay. Amount is always positive; Deduction is subtracted.
/// Holds totals only: no patient, tooth or treatment text, because payroll staff have no clinical access.
/// </summary>
public sealed class PayrollLine : Entity, ITenantOwned
{
    public Guid OrganizationId { get; set; }
    public Guid RunId { get; private set; }
    public Guid UserId { get; private set; }
    public string EmployeeName { get; private set; } = string.Empty;
    public PayrollLineKind Kind { get; private set; }
    public decimal Amount { get; private set; }
    public decimal? BaseAmount { get; private set; }
    public decimal? Percent { get; private set; }
    public int? WorkCount { get; private set; }
    public string? Note { get; private set; }
    public Guid? CreatedById { get; private set; }

    public decimal Signed => Kind is PayrollLineKind.Deduction or PayrollLineKind.Refund ? -Amount : Amount;

    public static PayrollLine Work(Guid runId, Guid userId, string name, decimal baseAmount, decimal percent, int count) =>
        new() { RunId = runId, UserId = userId, EmployeeName = name, Kind = PayrollLineKind.Work, BaseAmount = baseAmount, Percent = percent, WorkCount = count, Amount = Money.Round(baseAmount * percent / 100m) };

    public static PayrollLine Fixed(Guid runId, Guid userId, string name, decimal amount) =>
        new() { RunId = runId, UserId = userId, EmployeeName = name, Kind = PayrollLineKind.Fixed, Amount = amount };

    /// <summary>Money received for attributed invoice lines; a negative base is a refund.</summary>
    public static PayrollLine FromReceipts(Guid runId, Guid userId, string name, decimal signedBase, decimal percent, int count) =>
        new()
        {
            RunId = runId, UserId = userId, EmployeeName = name, Kind = signedBase < 0 ? PayrollLineKind.Refund : PayrollLineKind.Received,
            BaseAmount = Math.Abs(signedBase), Percent = percent, WorkCount = count, Amount = Tabassum.Domain.Finance.Money.Round(Math.Abs(signedBase) * percent / 100m),
        };

    /// <summary>Work done outside treatment plans, entered and explained by a person.</summary>
    public static PayrollLine ManualWork(Guid runId, Guid userId, string name, decimal baseAmount, decimal percent, string note, Guid by)
    {
        var line = Adjustment(runId, userId, name, PayrollLineKind.Bonus, baseAmount, note, by);
        line.Kind = PayrollLineKind.ManualWork;
        line.BaseAmount = baseAmount;
        line.Percent = percent;
        line.Amount = Tabassum.Domain.Finance.Money.Round(baseAmount * percent / 100m);
        return line;
    }

    public static PayrollLine Adjustment(Guid runId, Guid userId, string name, PayrollLineKind kind, decimal amount, string note, Guid by)
    {
        if (kind is not (PayrollLineKind.Bonus or PayrollLineKind.Deduction)) throw new ArgumentException("Bonus or Deduction expected.", nameof(kind));
        if (amount is <= 0 or > 9_999_999_999m || decimal.Round(amount, 2) != amount) throw new ArgumentException("Must be a positive amount with two decimals.", nameof(amount));
        if (string.IsNullOrWhiteSpace(note) || note.Trim().Length > 300) throw new ArgumentException("A reason is required (max 300).", nameof(note));
        return new() { RunId = runId, UserId = userId, EmployeeName = name, Kind = kind, Amount = amount, Note = note.Trim(), CreatedById = by };
    }
}

/// <summary>
/// Which dentist an invoice line's money belongs to. Invoices carry no dentist, so staff state it explicitly. Append-only:
/// the highest version wins; a null dentist removes the attribution.
/// </summary>
public sealed class PaymentAttribution : Entity, ITenantOwned
{
    public Guid OrganizationId { get; set; }
    public Guid InvoiceLineId { get; private set; }
    public Guid? DentistId { get; private set; }
    public int Version { get; private set; }
    public string? Reason { get; private set; }
    public Guid AssignedById { get; private set; }

    public static PaymentAttribution Create(Guid invoiceLineId, Guid? dentistId, int version, string? reason, Guid by)
    {
        if (version < 1) throw new ArgumentException("Invalid version.", nameof(version));
        if (version > 1 && string.IsNullOrWhiteSpace(reason)) throw new ArgumentException("A reason is required to change the dentist.", nameof(reason));
        if (reason is { Length: > 300 }) throw new ArgumentException("Reason is too long (max 300).", nameof(reason));
        return new PaymentAttribution
        {
            InvoiceLineId = invoiceLineId, DentistId = dentistId, Version = version,
            Reason = string.IsNullOrWhiteSpace(reason) ? null : reason.Trim(), AssignedById = by,
        };
    }
}

/// <summary>
/// The part of an invoice line's received money (signed) that one payroll run counted. Runs that are draft or posted
/// together are the ledger that prevents money from being counted twice.
/// </summary>
public sealed class PayrollMoneyShare : Entity, ITenantOwned
{
    public Guid OrganizationId { get; set; }
    public Guid RunId { get; private set; }
    public Guid InvoiceLineId { get; private set; }
    public Guid UserId { get; private set; }
    public decimal Amount { get; private set; }

    public static PayrollMoneyShare Create(Guid runId, Guid invoiceLineId, Guid userId, decimal amount) =>
        new() { RunId = runId, InvoiceLineId = invoiceLineId, UserId = userId, Amount = amount };
}
