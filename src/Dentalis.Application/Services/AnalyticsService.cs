using Dentalis.Application.Abstractions;
using Dentalis.Contracts;
using Dentalis.Domain.Finance;
using Dentalis.Domain.Scheduling;
using Microsoft.EntityFrameworkCore;

namespace Dentalis.Application.Services;

/// <summary>
/// Read-only business analytics (INT-001). Money is decimal; "Collected" is payments minus reversals by ledger date,
/// "Billed" is issued invoices by issue date. Only narrow projections are loaded; tenant isolation comes from the global query filters.
/// </summary>
public sealed class AnalyticsService(IAppDbContext db, IUserDirectory directory, ITenantContext tenant, TimeProvider clock)
{
    public async Task<AnalyticsOverviewDto> OverviewAsync(int months, CancellationToken ct)
    {
        months = Math.Clamp(months, 1, 24);
        var now = clock.GetUtcNow();
        var first = new DateTimeOffset(now.Year, now.Month, 1, 0, 0, 0, TimeSpan.Zero).AddMonths(-(months - 1));

        var invoices = await db.Invoices.AsNoTracking().Where(i => i.Status == InvoiceStatus.Issued)
            .Select(i => new { i.Id, i.Total, i.IssuedAt, i.Currency }).ToListAsync(ct);
        var ledger = await db.Payments.AsNoTracking().Select(p => new { p.InvoiceId, p.Kind, p.Amount, p.CreatedAt }).ToListAsync(ct);
        var net = ledger.GroupBy(p => p.InvoiceId).ToDictionary(g => g.Key, g => g.Sum(p => p.Kind == PaymentKind.Payment ? p.Amount : -p.Amount));
        var currency = invoices.Select(i => i.Currency).FirstOrDefault() ?? "TJS";

        var revenue = Enumerable.Range(0, months).Select(k =>
        {
            var from = first.AddMonths(k); var to = from.AddMonths(1);
            var billed = invoices.Where(i => i.IssuedAt >= from && i.IssuedAt < to).Sum(i => i.Total);
            var collected = ledger.Where(p => p.CreatedAt >= from && p.CreatedAt < to).Sum(p => p.Kind == PaymentKind.Payment ? p.Amount : -p.Amount);
            return new MonthRevenueDto(from.ToString("yyyy-MM"), billed, collected);
        }).ToList();
        var open = invoices.Where(i => i.Total - net.GetValueOrDefault(i.Id) > 0).ToList();
        var debt = open.Sum(i => i.Total - net.GetValueOrDefault(i.Id));

        var appts = await db.Appointments.AsNoTracking().Where(a => a.StartsAt >= first)
            .Select(a => new { a.DentistId, a.Status, a.StartsAt }).ToListAsync(ct);
        var byStatus = appts.GroupBy(a => a.Status).OrderBy(g => g.Key).Select(g => new StatusCountDto(g.Key.ToString(), g.Count())).ToList();
        var names = await ResolveDentistNamesAsync(appts.Select(a => a.DentistId).Distinct().ToList(), ct);
        var load = appts.GroupBy(a => a.DentistId).Select(g => new DentistLoadDto(g.Key, names.GetValueOrDefault(g.Key, "—"),
            g.Count(a => a.Status == AppointmentStatus.Completed),
            g.Count(a => a.Status is AppointmentStatus.Scheduled or AppointmentStatus.Confirmed or AppointmentStatus.Arrived or AppointmentStatus.InProgress),
            g.Count(a => a.Status is AppointmentStatus.Cancelled or AppointmentStatus.NoShow))).OrderByDescending(d => d.Completed + d.Scheduled).ToList();
        var weekday = new int[7];
        foreach (var a in appts.Where(a => a.Status is not (AppointmentStatus.Cancelled or AppointmentStatus.NoShow))) weekday[((int)a.StartsAt.DayOfWeek + 6) % 7]++;

        return new AnalyticsOverviewDto(currency, revenue, debt, open.Count, byStatus, load, weekday);
    }

    private async Task<Dictionary<Guid, string>> ResolveDentistNamesAsync(List<Guid> ids, CancellationToken ct)
    {
        var all = await directory.ListAsync(tenant.RequireOrganization(), ct);
        return all.Where(u => ids.Contains(u.Id)).ToDictionary(u => u.Id, u => u.FullName);
    }
}
