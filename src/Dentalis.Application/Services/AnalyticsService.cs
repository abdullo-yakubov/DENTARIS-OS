using System.Globalization;
using Dentalis.Application.Abstractions;
using Dentalis.Application.Reports;
using Dentalis.Application.Scheduling;
using Dentalis.Contracts;
using Dentalis.Domain.Finance;
using Dentalis.Domain.Scheduling;
using Microsoft.EntityFrameworkCore;

namespace Dentalis.Application.Services;

/// <summary>
/// Read-only business analytics (INT-001). Money is decimal; "Collected" is payments minus reversals by ledger date,
/// "Billed" is issued invoices by issue date. Months and weekdays are those of the clinic time zone.
/// Aggregation happens in SQL; tenant isolation comes from the global query filters.
/// </summary>
public sealed class AnalyticsService(IAppDbContext db, IUserDirectory directory, ITenantContext tenant, TimeProvider clock)
{
    public async Task<AnalyticsOverviewDto> OverviewAsync(int months, CancellationToken ct)
    {
        months = Math.Clamp(months, 1, 24);
        var zone = await db.ZoneAsync(ct);
        var today = ClinicTime.LocalDate(clock.GetUtcNow(), zone);
        var first = new DateOnly(today.Year, today.Month, 1).AddMonths(-(months - 1));
        var start = ClinicTime.ToUtc(first, TimeOnly.MinValue, zone);
        var currency = await db.Organizations.AsNoTracking().Select(o => o.CurrencyCode).SingleAsync(ct);

        // Grouped by UTC quarter hour: every time-zone offset is a whole number of quarters, so local dates stay exact.
        var billed = (await db.Invoices.AsNoTracking()
            .Where(i => i.Status == InvoiceStatus.Issued && i.IssuedAt >= start)
            .GroupBy(i => new { i.IssuedAt!.Value.Year, i.IssuedAt!.Value.Month, i.IssuedAt!.Value.Day, i.IssuedAt!.Value.Hour, Quarter = i.IssuedAt!.Value.Minute / 15 })
            .Select(g => new { g.Key, Amount = g.Sum(i => i.Total) })
            .ToListAsync(ct))
            .Select(g => (Month: MonthOf(ReportMath.Instant(g.Key.Year, g.Key.Month, g.Key.Day, g.Key.Hour, g.Key.Quarter), zone), g.Amount))
            .ToLookup(x => x.Month, x => x.Amount);
        var collected = (await db.Payments.AsNoTracking().Where(p => p.CreatedAt >= start)
            .GroupBy(p => new { p.CreatedAt.Year, p.CreatedAt.Month, p.CreatedAt.Day, p.CreatedAt.Hour, Quarter = p.CreatedAt.Minute / 15 })
            .Select(g => new { g.Key, Amount = g.Sum(p => p.Kind == PaymentKind.Payment ? p.Amount : -p.Amount) })
            .ToListAsync(ct))
            .Select(g => (Month: MonthOf(ReportMath.Instant(g.Key.Year, g.Key.Month, g.Key.Day, g.Key.Hour, g.Key.Quarter), zone), g.Amount))
            .ToLookup(x => x.Month, x => x.Amount);
        var revenue = Enumerable.Range(0, months).Select(k =>
        {
            var month = first.AddMonths(k);
            return new MonthRevenueDto(month.ToString("yyyy-MM", CultureInfo.InvariantCulture), billed[month].Sum(), collected[month].Sum());
        }).ToList();

        // Debt covers all time, so only the balances of invoices that are still open leave the database.
        var open = await db.Invoices.AsNoTracking().Where(i => i.Status == InvoiceStatus.Issued)
            .Select(i => i.Total - db.Payments.Where(p => p.InvoiceId == i.Id).Sum(p => p.Kind == PaymentKind.Payment ? p.Amount : -p.Amount))
            .Where(balance => balance > 0)
            .ToListAsync(ct);

        var appts = (await db.Appointments.AsNoTracking().Where(a => a.StartsAt >= start)
            .GroupBy(a => new { a.DentistId, a.Status, a.StartsAt.Year, a.StartsAt.Month, a.StartsAt.Day, a.StartsAt.Hour, Quarter = a.StartsAt.Minute / 15 })
            .Select(g => new { g.Key, Count = g.Count() })
            .ToListAsync(ct))
            .Select(g => new
            {
                g.Key.DentistId,
                g.Key.Status,
                Date = ClinicTime.LocalDate(ReportMath.Instant(g.Key.Year, g.Key.Month, g.Key.Day, g.Key.Hour, g.Key.Quarter), zone),
                g.Count,
            })
            .ToList();
        var byStatus = appts.GroupBy(a => a.Status).OrderBy(g => g.Key)
            .Select(g => new StatusCountDto(g.Key.ToString(), g.Sum(a => a.Count))).ToList();
        var names = (await directory.ListAsync(tenant.RequireOrganization(), ct)).ToDictionary(u => u.Id, u => u.FullName);
        var load = appts.GroupBy(a => a.DentistId).Select(g => new DentistLoadDto(g.Key, names.GetValueOrDefault(g.Key, "—"),
            g.Where(a => a.Status == AppointmentStatus.Completed).Sum(a => a.Count),
            g.Where(a => a.Status is AppointmentStatus.Scheduled or AppointmentStatus.Confirmed or AppointmentStatus.Arrived or AppointmentStatus.InProgress).Sum(a => a.Count),
            g.Where(a => a.Status is AppointmentStatus.Cancelled or AppointmentStatus.NoShow).Sum(a => a.Count)))
            .OrderByDescending(d => d.Completed + d.Scheduled).ToList();
        var weekday = new int[7];
        foreach (var a in appts.Where(a => a.Status is not (AppointmentStatus.Cancelled or AppointmentStatus.NoShow)))
            weekday[((int)a.Date.DayOfWeek + 6) % 7] += a.Count;

        return new AnalyticsOverviewDto(currency, revenue, open.Sum(), open.Count, byStatus, load, weekday);
    }

    private static DateOnly MonthOf(DateTimeOffset instant, TimeZoneInfo zone)
    {
        var date = ClinicTime.LocalDate(instant, zone);
        return new DateOnly(date.Year, date.Month, 1);
    }
}
