using Dentalis.Domain.Finance;

namespace Dentalis.UnitTests;

public class FinanceDomainTests
{
    private static Invoice NewIssued(decimal price = 10m, decimal qty = 3m)
    {
        var i = Invoice.Create(Guid.NewGuid(), 1, "tjs", Guid.NewGuid(), [("Filling", qty, price, 16)]);
        i.Issue(DateTimeOffset.UtcNow);
        return i;
    }

    [Fact] public void Total_is_sum_of_rounded_lines_in_decimal() =>
        Assert.Equal(0.30m, Invoice.Create(Guid.NewGuid(), 1, "TJS", Guid.NewGuid(), [("a", 1m, 0.10m, null), ("b", 1m, 0.20m, null)]).Total);

    [Fact] public void Invoice_requires_lines_and_valid_currency()
    {
        Assert.Throws<ArgumentException>(() => Invoice.Create(Guid.NewGuid(), 1, "TJS", Guid.NewGuid(), []));
        Assert.Throws<ArgumentException>(() => Invoice.Create(Guid.NewGuid(), 1, "TJSX", Guid.NewGuid(), [("a", 1m, 1m, null)]));
        Assert.Throws<ArgumentException>(() => Invoice.Create(Guid.NewGuid(), 1, "TJS", Guid.NewGuid(), [("a", 1m, 1.001m, null)]));
        Assert.Throws<ArgumentException>(() => Invoice.Create(Guid.NewGuid(), 1, "TJS", Guid.NewGuid(), [("a", 1m, 1m, 99)]));
    }

    [Fact] public void Payment_requires_issued_invoice_and_cannot_exceed_balance()
    {
        var draft = Invoice.Create(Guid.NewGuid(), 1, "TJS", Guid.NewGuid(), [("a", 1m, 10m, null)]);
        Assert.Throws<InvalidOperationException>(() => draft.RecordPayment(0, 5m, PaymentMethod.Cash, "k", Guid.NewGuid()));
        var inv = NewIssued(); // 30
        Assert.Throws<InvalidOperationException>(() => inv.RecordPayment(25m, 6m, PaymentMethod.Cash, "k", Guid.NewGuid()));
        Assert.Equal(PaymentKind.Payment, inv.RecordPayment(25m, 5m, PaymentMethod.Cash, "k", Guid.NewGuid()).Kind);
    }

    [Fact] public void Reversal_needs_reason_and_matches_original()
    {
        var inv = NewIssued();
        var p = inv.RecordPayment(0, 20m, PaymentMethod.Card, "k1", Guid.NewGuid());
        Assert.Throws<ArgumentException>(() => inv.Reverse(p, 20m, " ", "k2", Guid.NewGuid()));
        var r = inv.Reverse(p, 20m, "duplicate", "k2", Guid.NewGuid());
        Assert.Equal(PaymentKind.Reversal, r.Kind); Assert.Equal(20m, r.Amount); Assert.Equal(p.Id, r.ReversesPaymentId);
    }

    [Fact] public void Void_needs_reason_and_zero_net()
    {
        var inv = NewIssued();
        Assert.Throws<ArgumentException>(() => inv.Void(Guid.NewGuid(), "", 0, DateTimeOffset.UtcNow));
        Assert.Throws<InvalidOperationException>(() => inv.Void(Guid.NewGuid(), "x", 5m, DateTimeOffset.UtcNow));
        inv.Void(Guid.NewGuid(), "x", 0, DateTimeOffset.UtcNow);
        Assert.Equal(InvoiceStatus.Voided, inv.Status);
    }
}
