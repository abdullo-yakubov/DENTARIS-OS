using Dentalis.Domain.Common;

namespace Dentalis.Domain.Finance;

public enum InvoiceStatus { Draft = 0, Issued = 1, Voided = 2 }
public enum PaymentKind { Payment = 0, Reversal = 1 }
public enum PaymentMethod { Cash = 0, Card = 1, Transfer = 2 }

public sealed class InvoiceLine : Entity, ITenantOwned
{
    public Guid OrganizationId { get; set; }
    public Guid InvoiceId { get; private set; }
    public string Description { get; private set; } = string.Empty;
    public decimal Quantity { get; private set; }
    public decimal UnitPrice { get; private set; }
    public int? Tooth { get; private set; }
    public decimal Total => Money.Round(Quantity * UnitPrice);

    internal static InvoiceLine Create(Guid invoiceId, string description, decimal quantity, decimal unitPrice, int? tooth)
    {
        if (string.IsNullOrWhiteSpace(description) || description.Length > 300) throw new ArgumentException("Invalid description.", nameof(description));
        if (quantity <= 0 || quantity > 9999) throw new ArgumentException("Quantity must be positive.", nameof(quantity));
        if (unitPrice < 0 || unitPrice > 1_000_000_000m) throw new ArgumentException("Invalid price.", nameof(unitPrice));
        if (decimal.Round(unitPrice, 2) != unitPrice) throw new ArgumentException("Price has at most 2 decimals.", nameof(unitPrice));
        if (tooth is { } t && !Clinical.Fdi.IsValid(t)) throw new ArgumentException("Not a valid FDI tooth number.", nameof(tooth));
        return new InvoiceLine { InvoiceId = invoiceId, Description = description.Trim(), Quantity = quantity, UnitPrice = unitPrice, Tooth = tooth };
    }
}

public static class Money
{
    public static decimal Round(decimal v) => decimal.Round(v, 2, MidpointRounding.ToEven);
}

/// <summary>
/// An invoice. Lines are fixed at creation. Once issued it is immutable; money movements are recorded only
/// as append-only <see cref="Payment"/> ledger rows, and mistakes are corrected by reversing rows, never by edits.
/// </summary>
public sealed class Invoice : Entity, ITenantOwned
{
    private readonly List<InvoiceLine> _lines = [];
    public Guid OrganizationId { get; set; }
    public long Number { get; private set; }
    public Guid PatientId { get; private set; }
    public string Currency { get; private set; } = "TJS";
    public InvoiceStatus Status { get; private set; }
    public decimal Total { get; private set; }
    public Guid CreatedById { get; private set; }
    public DateTimeOffset? IssuedAt { get; private set; }
    public DateTimeOffset? VoidedAt { get; private set; }
    public Guid? VoidedById { get; private set; }
    public string? VoidReason { get; private set; }
    /// <summary>Bumped on every ledger movement; with the row version it serialises concurrent payments.</summary>
    public int LedgerVersion { get; private set; }
    public IReadOnlyList<InvoiceLine> Lines => _lines;

    public static Invoice Create(Guid patientId, long number, string currency, Guid by,
        IEnumerable<(string Description, decimal Quantity, decimal UnitPrice, int? Tooth)> lines)
    {
        if (string.IsNullOrWhiteSpace(currency) || currency.Length != 3) throw new ArgumentException("Currency must be a 3-letter code.", nameof(currency));
        var inv = new Invoice { PatientId = patientId, Number = number, Currency = currency.ToUpperInvariant(), CreatedById = by, Status = InvoiceStatus.Draft };
        foreach (var l in lines) inv._lines.Add(InvoiceLine.Create(inv.Id, l.Description, l.Quantity, l.UnitPrice, l.Tooth));
        if (inv._lines.Count == 0) throw new ArgumentException("An invoice needs at least one line.", nameof(lines));
        inv.Total = inv._lines.Sum(x => x.Total);
        return inv;
    }

    public void Issue(DateTimeOffset at)
    {
        if (Status != InvoiceStatus.Draft) throw new InvalidOperationException("Only a draft can be issued.");
        if (Total <= 0) throw new InvalidOperationException("A zero-total invoice cannot be issued.");
        Status = InvoiceStatus.Issued; IssuedAt = at;
    }

    /// <param name="netPaid">Payments minus reversals currently on the ledger.</param>
    public void Void(Guid by, string reason, decimal netPaid, DateTimeOffset at)
    {
        if (Status == InvoiceStatus.Voided) throw new InvalidOperationException("The invoice is already voided.");
        if (string.IsNullOrWhiteSpace(reason)) throw new ArgumentException("A reason is required.", nameof(reason));
        if (netPaid != 0) throw new InvalidOperationException("Reverse the payments before voiding the invoice.");
        Status = InvoiceStatus.Voided; VoidedAt = at; VoidedById = by; VoidReason = reason.Trim();
    }

    public Payment RecordPayment(decimal netPaid, decimal amount, PaymentMethod method, string idempotencyKey, Guid by)
    {
        if (Status != InvoiceStatus.Issued) throw new InvalidOperationException("Payments are accepted only on an issued invoice.");
        ValidateAmount(amount);
        if (netPaid + amount > Total) throw new InvalidOperationException("The payment exceeds the outstanding balance.");
        LedgerVersion++;
        return Payment.Create(Id, PaymentKind.Payment, amount, method, idempotencyKey, null, null, by);
    }

    public Payment Reverse(Payment original, decimal netPaid, string reason, string idempotencyKey, Guid by)
    {
        if (Status == InvoiceStatus.Voided) throw new InvalidOperationException("The invoice is voided.");
        if (original.InvoiceId != Id || original.Kind != PaymentKind.Payment) throw new InvalidOperationException("Only a payment of this invoice can be reversed.");
        if (string.IsNullOrWhiteSpace(reason)) throw new ArgumentException("A reason is required.", nameof(reason));
        if (netPaid < original.Amount) throw new InvalidOperationException("Nothing left to reverse.");
        LedgerVersion++;
        return Payment.Create(Id, PaymentKind.Reversal, original.Amount, original.Method, idempotencyKey, original.Id, reason.Trim(), by);
    }

    private static void ValidateAmount(decimal amount)
    {
        if (amount <= 0 || amount > 1_000_000_000m) throw new ArgumentException("Amount must be positive.", nameof(amount));
        if (decimal.Round(amount, 2) != amount) throw new ArgumentException("Amount has at most 2 decimals.", nameof(amount));
    }
}

/// <summary>Append-only ledger row. Never updated or deleted.</summary>
public sealed class Payment : Entity, ITenantOwned
{
    public Guid OrganizationId { get; set; }
    public Guid InvoiceId { get; private set; }
    public PaymentKind Kind { get; private set; }
    public decimal Amount { get; private set; }
    public PaymentMethod Method { get; private set; }
    public string IdempotencyKey { get; private set; } = string.Empty;
    public Guid? ReversesPaymentId { get; private set; }
    public string? Reason { get; private set; }
    public Guid RecordedById { get; private set; }

    internal static Payment Create(Guid invoiceId, PaymentKind kind, decimal amount, PaymentMethod method, string key, Guid? reverses, string? reason, Guid by)
    {
        if (string.IsNullOrWhiteSpace(key) || key.Length > 64) throw new ArgumentException("An idempotency key (max 64 chars) is required.", nameof(key));
        return new Payment { InvoiceId = invoiceId, Kind = kind, Amount = amount, Method = method, IdempotencyKey = key.Trim(), ReversesPaymentId = reverses, Reason = reason, RecordedById = by };
    }
}
