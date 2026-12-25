namespace Dentalis.Contracts;

/// <summary>Salary calculation. Totals only: nothing here names a patient, a tooth or a treatment.</summary>
/// <param name="Superseded">A newer version for the same date replaced these terms.</param>
public sealed record PayRuleDto(DateOnly EffectiveFrom, decimal Percent, decimal FixedAmount, string Basis, int Version, string? Reason,
    DateTimeOffset CreatedAt, bool Superseded);
/// <param name="Rule">Terms in force today (clinic calendar); null when there are none yet.</param>
/// <param name="History">All terms, newest first, including ones that start in the future and replaced versions.</param>
public sealed record PayrollEmployeeDto(Guid UserId, string Name, IReadOnlyList<string> Roles, bool IsActive, PayRuleDto? Rule, IReadOnlyList<PayRuleDto> History);
/// <param name="Basis">"Work" (default) or "Payments".</param>
/// <param name="Reason">Required when terms for this date already exist: they are replaced by a new version.</param>
public sealed record PayRuleRequest(Guid UserId, DateOnly EffectiveFrom, decimal Percent, decimal FixedAmount, string? Basis = null, string? Reason = null);

public sealed record PayrollRunRequest(DateOnly PeriodStart, DateOnly PeriodEnd, string? Note);
/// <param name="Kind">"Bonus", "Deduction" or "ManualWork" (then <paramref name="Amount"/> is the price of the work).</param>
/// <param name="WorkDate">ManualWork only: the day of the work, default the end of the period.</param>
public sealed record PayrollAdjustmentRequest(Guid UserId, string Kind, decimal Amount, string Note, DateOnly? WorkDate = null);
public sealed record PayrollReasonRequest(string Reason);

public sealed record PayrollRunSummaryDto(Guid Id, DateOnly PeriodStart, DateOnly PeriodEnd, string Status, decimal Total, int Employees,
    DateTimeOffset CreatedAt, DateTimeOffset? PostedAt);

public sealed record PayrollWarningDto(string Code, Guid? UserId, string? Name, int Count);
public sealed record PayrollLineDto(Guid Id, string Kind, decimal Amount, decimal? BaseAmount, decimal? Percent, int? WorkCount, string? Note);
public sealed record PayrollEmployeePayDto(Guid UserId, string Name, decimal Total, IReadOnlyList<PayrollLineDto> Lines);

public sealed record PayrollRunDto(Guid Id, DateOnly PeriodStart, DateOnly PeriodEnd, string Status, string? Note, DateTimeOffset CalculatedAt,
    bool CanPost, string? PostBlockedReason, bool Stale, DateTimeOffset? PostedAt, string? PostedByName, DateTimeOffset? ClosedAt, string? ClosedByName,
    string? CloseReason, decimal Total, IReadOnlyList<PayrollWarningDto> Warnings, IReadOnlyList<PayrollEmployeePayDto> Employees);

public sealed record PayDentistDto(Guid Id, string Name);
public sealed record PayAttributionLineDto(Guid LineId, string Description, decimal Total, Guid? DentistId, int Version);
public sealed record PayAttributionInvoiceDto(Guid InvoiceId, string Number, decimal Received, IReadOnlyList<PayAttributionLineDto> Lines);
public sealed record PayAttributionsDto(IReadOnlyList<PayDentistDto> Dentists, IReadOnlyList<PayAttributionInvoiceDto> Invoices, bool Truncated);
public sealed record PayAttributionRequest(Guid InvoiceLineId, Guid? DentistId, string? Reason);
