using Tabassum.Domain.Common;

namespace Tabassum.Domain.Finance;

public enum ExpenseCategory { Rent, Utilities, Supplies, Salary, Marketing, Equipment, Other }

/// <summary>A cash-desk shift. Opened with a float, closed with a counted amount; a closed shift is immutable.</summary>
public sealed class CashShift : Entity, ITenantOwned
{
    public Guid OrganizationId { get; set; }
    public Guid OpenedById { get; private set; }
    public DateTimeOffset OpenedAt { get; private set; }
    public decimal OpeningAmount { get; private set; }
    public Guid? ClosedById { get; private set; }
    public DateTimeOffset? ClosedAt { get; private set; }
    public decimal? ExpectedAmount { get; private set; }
    public decimal? CountedAmount { get; private set; }
    public string? Note { get; private set; }
    public bool IsOpen => ClosedAt is null;

    public static CashShift Open(Guid userId, decimal openingAmount, DateTimeOffset now)
    {
        if (openingAmount < 0 || decimal.Round(openingAmount, 2) != openingAmount) throw new ArgumentException("Opening amount must be a non-negative amount with at most 2 decimals.");
        return new CashShift { OpenedById = userId, OpenedAt = now, OpeningAmount = openingAmount };
    }

    public void Close(Guid userId, decimal expected, decimal counted, string? note, DateTimeOffset now)
    {
        if (!IsOpen) throw new InvalidOperationException("The shift is already closed.");
        if (counted < 0 || decimal.Round(counted, 2) != counted) throw new ArgumentException("Counted amount must be a non-negative amount with at most 2 decimals.");
        ClosedById = userId; ClosedAt = now; ExpectedAmount = expected; CountedAmount = counted; Note = note?.Trim();
    }
}

/// <summary>An operating expense (rent, supplies, salary...). Never deleted: a mistake is voided with author, time and reason.</summary>
public sealed class Expense : Entity, ITenantOwned
{
    public Guid OrganizationId { get; set; }
    public ExpenseCategory Category { get; private set; }
    public decimal Amount { get; private set; }
    public PaymentMethod Method { get; private set; }
    public DateTimeOffset SpentAt { get; private set; }
    public string Description { get; private set; } = string.Empty;
    public Guid RecordedById { get; private set; }
    public Guid? ShiftId { get; private set; }
    public DateTimeOffset? VoidedAt { get; private set; }
    public Guid? VoidedById { get; private set; }
    public string? VoidReason { get; private set; }

    public static Expense Create(ExpenseCategory category, decimal amount, PaymentMethod method, DateTimeOffset spentAt, string description, Guid userId, Guid? shiftId)
    {
        if (amount <= 0 || decimal.Round(amount, 2) != amount) throw new ArgumentException("Amount must be positive with at most 2 decimals.");
        if (string.IsNullOrWhiteSpace(description) || description.Trim().Length > 300) throw new ArgumentException("Description is required (max 300).");
        return new Expense { Category = category, Amount = amount, Method = method, SpentAt = spentAt, Description = description.Trim(), RecordedById = userId, ShiftId = shiftId };
    }

    public void Void(Guid userId, string reason, DateTimeOffset now)
    {
        if (VoidedAt is not null) throw new InvalidOperationException("The expense is already voided.");
        if (string.IsNullOrWhiteSpace(reason)) throw new ArgumentException("A reason is required.");
        VoidedAt = now; VoidedById = userId; VoidReason = reason.Trim();
    }
}
