using Dentalis.Application.Abstractions;
using Dentalis.Contracts;
using Dentalis.Domain.Finance;
using Dentalis.Domain.Patients;
using Microsoft.EntityFrameworkCore;

namespace Dentalis.Application.Services;

/// <summary>
/// Invoices and the payment ledger. Permissions (finance.read / finance.write) are enforced at the API edge,
/// tenant isolation by the persistence layer. Ledger rows are append-only; corrections are reversing rows.
/// Concurrent payments on one invoice are serialised by the invoice row version (a conflict is returned, never an overpayment).
/// </summary>
public sealed class FinanceService(IAppDbContext db, ITenantContext tenant, IAuditWriter audit, TimeProvider clock)
{
    public async Task<IReadOnlyList<InvoiceSummaryDto>> ListAsync(Guid? patientId, CancellationToken ct)
    {
        var q = db.Invoices.AsNoTracking().AsQueryable();
        if (patientId is { } p) q = q.Where(i => i.PatientId == p);
        var rows = await q.OrderByDescending(i => i.Number).Take(200).ToListAsync(ct);
        var ids = rows.Select(r => r.Id).ToList();
        var ledger = await db.Payments.AsNoTracking().Where(x => ids.Contains(x.InvoiceId)).ToListAsync(ct);
        return rows.Select(i => { var paid = Net(ledger.Where(x => x.InvoiceId == i.Id)); return new InvoiceSummaryDto(i.Id, i.Number, i.PatientId, i.Currency, i.Status.ToString(), i.Total, paid, i.Total - paid, i.CreatedAt); }).ToList();
    }

    public async Task<InvoiceDto> GetAsync(Guid id, CancellationToken ct)
    {
        var (inv, ledger) = await LoadAsync(id, track: false, ct);
        return Map(inv, ledger);
    }

    public async Task<InvoiceDto> CreateAsync(CreateInvoiceRequest req, CancellationToken ct)
    {
        var user = RequireUser();
        if (!await db.Patients.AnyAsync(p => p.Id == req.PatientId, ct)) throw new NotFoundException();
        var v = new Validator().Check(req.Lines is { Count: > 0 and <= 100 }, nameof(req.Lines), "1 to 100 lines are required.");
        v.ThrowIfInvalid();
        var next = (await db.Invoices.Select(i => (long?)i.Number).MaxAsync(ct) ?? 0) + 1;
        var inv = Domain(() => Invoice.Create(req.PatientId, next, req.Currency ?? "TJS", user, req.Lines.Select(l => (l.Description, l.Quantity, l.UnitPrice, l.Tooth))));
        db.Invoices.Add(inv);
        foreach (var l in inv.Lines) db.InvoiceLines.Add(l);
        audit.Record("finance.invoice.created", nameof(Invoice), inv.Id.ToString());
        await db.SaveChangesAsync(ct);
        return Map(inv, []);
    }

    public async Task<InvoiceDto> IssueAsync(Guid id, CancellationToken ct)
    {
        var (inv, ledger) = await LoadAsync(id, track: true, ct);
        Domain(() => inv.Issue(clock.GetUtcNow()));
        audit.Record("finance.invoice.issued", nameof(Invoice), id.ToString());
        await db.SaveChangesAsync(ct);
        return Map(inv, ledger);
    }

    public async Task<InvoiceDto> VoidAsync(Guid id, string reason, CancellationToken ct)
    {
        new Validator().Required(reason, nameof(reason), 500).ThrowIfInvalid();
        var (inv, ledger) = await LoadAsync(id, track: true, ct);
        Domain(() => inv.Void(RequireUser(), reason, Net(ledger), clock.GetUtcNow()));
        audit.Record("finance.invoice.voided", nameof(Invoice), id.ToString());
        await db.SaveChangesAsync(ct);
        return Map(inv, ledger);
    }

    /// <summary>Idempotent: replaying the same key with the same payload returns the original row.</summary>
    public async Task<InvoiceDto> RecordPaymentAsync(Guid id, RecordPaymentRequest req, CancellationToken ct)
    {
        new Validator().Required(req.IdempotencyKey, nameof(req.IdempotencyKey), 64)
            .Check(Enum.TryParse<PaymentMethod>(req.Method, true, out _), nameof(req.Method), "Invalid value.").ThrowIfInvalid();
        var method = Enum.Parse<PaymentMethod>(req.Method, true);
        var (inv, ledger) = await LoadAsync(id, track: true, ct);
        var key = req.IdempotencyKey.Trim();
        var existing = await db.Payments.AsNoTracking().FirstOrDefaultAsync(p => p.IdempotencyKey == key, ct);
        if (existing is not null)
        {
            if (existing.InvoiceId != id || existing.Kind != PaymentKind.Payment || existing.Amount != req.Amount || existing.Method != method)
                throw new ConflictException("The idempotency key was already used for a different operation.");
            return Map(inv, ledger);
        }
        var user = RequireUser();
        var p = Domain(() => inv.RecordPayment(Net(ledger), req.Amount, method, key, user));
        db.Payments.Add(p);
        audit.Record("finance.payment.recorded", nameof(Invoice), id.ToString());
        await db.SaveChangesAsync(ct);
        return Map(inv, [.. ledger, p]);
    }

    public async Task<InvoiceDto> ReverseAsync(Guid id, Guid paymentId, ReversePaymentRequest req, CancellationToken ct)
    {
        new Validator().Required(req.Reason, nameof(req.Reason), 500).Required(req.IdempotencyKey, nameof(req.IdempotencyKey), 64).ThrowIfInvalid();
        var (inv, ledger) = await LoadAsync(id, track: true, ct);
        var key = req.IdempotencyKey.Trim();
        var existing = await db.Payments.AsNoTracking().FirstOrDefaultAsync(p => p.IdempotencyKey == key, ct);
        if (existing is not null)
        {
            if (existing.InvoiceId != id || existing.Kind != PaymentKind.Reversal || existing.ReversesPaymentId != paymentId)
                throw new ConflictException("The idempotency key was already used for a different operation.");
            return Map(inv, ledger);
        }
        var original = ledger.FirstOrDefault(x => x.Id == paymentId) ?? throw new NotFoundException();
        if (ledger.Any(x => x.ReversesPaymentId == paymentId)) throw new ConflictException("The payment is already reversed.");
        var user = RequireUser();
        var r = Domain(() => inv.Reverse(original, Net(ledger), req.Reason, key, user));
        db.Payments.Add(r);
        audit.Record("finance.payment.reversed", nameof(Invoice), id.ToString());
        await db.SaveChangesAsync(ct);
        return Map(inv, [.. ledger, r]);
    }

    // ---------- helpers ----------

    private static decimal Net(IEnumerable<Payment> ledger) =>
        ledger.Sum(p => p.Kind == PaymentKind.Payment ? p.Amount : -p.Amount);

    private Guid RequireUser() => tenant.UserId ?? throw new ForbiddenException("No user in context.");

    private async Task<(Invoice, List<Payment>)> LoadAsync(Guid id, bool track, CancellationToken ct)
    {
        var q = db.Invoices.Include(i => i.Lines).Where(i => i.Id == id);
        if (!track) q = q.AsNoTracking();
        var inv = await q.SingleOrDefaultAsync(ct) ?? throw new NotFoundException();
        var ledger = await db.Payments.AsNoTracking().Where(p => p.InvoiceId == id).OrderBy(p => p.CreatedAt).ToListAsync(ct);
        return (inv, ledger);
    }

    private static InvoiceDto Map(Invoice i, IReadOnlyList<Payment> ledger)
    {
        var paid = Net(ledger);
        return new InvoiceDto(i.Id, i.Number, i.PatientId, i.Currency, i.Status.ToString(), i.Total, paid, i.Total - paid, i.CreatedAt, i.IssuedAt, i.VoidReason,
            i.Lines.Select(l => new InvoiceLineDto(l.Id, l.Description, l.Quantity, l.UnitPrice, l.Tooth, l.Total)).ToList(),
            ledger.Select(p => new PaymentDto(p.Id, p.Kind.ToString(), p.Amount, p.Method.ToString(), p.ReversesPaymentId, p.Reason, p.RecordedById, p.CreatedAt)).ToList());
    }

    private static T Domain<T>(Func<T> func)
    {
        try { return func(); }
        catch (InvalidOperationException ex) { throw new ConflictException(ex.Message); }
        catch (ArgumentException ex) { throw new ValidationFailedException(new Dictionary<string, string[]> { [ex.ParamName ?? "value"] = [ex.Message] }); }
    }
    private static void Domain(Action action) => Domain<object?>(() => { action(); return null; });
}
