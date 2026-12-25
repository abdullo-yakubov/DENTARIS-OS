using Tabassum.Application.Abstractions;
using Tabassum.Application.Inventory;
using Tabassum.Application.Scheduling;
using Tabassum.Contracts;
using Tabassum.Domain.Inventory;
using Microsoft.EntityFrameworkCore;

namespace Tabassum.Application.Inventory;

/// <summary>
/// "What to order today": read-only forecast over the stock journal. Three queries regardless of the item count;
/// tenant isolation by the persistence layer, inventory.read at the API edge.
/// </summary>
public sealed class StockForecastService(IAppDbContext db, TimeProvider clock)
{
    public async Task<IReadOnlyList<StockForecastDto>> ForecastAsync(CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var zone = await db.ZoneAsync(ct);
        var today = ClinicTime.LocalDate(now, zone);
        var since = now.AddDays(-StockForecast.WindowDays);
        var expiryLimit = today.AddDays(StockForecast.ExpiryWarningDays);

        var items = await db.StockItems.AsNoTracking().Where(i => !i.IsArchived)
            .Select(i => new { i.Id, i.Name, i.Unit, i.MinLevel }).ToListAsync(ct);
        var batches = (await db.StockBatches.AsNoTracking()
                .Where(b => b.Remaining > 0 && (b.ExpiresOn == null || b.ExpiresOn >= today))
                .Select(b => new { b.ItemId, b.Remaining, b.ExpiresOn }).ToListAsync(ct))
            .ToLookup(b => b.ItemId);
        // Only Issue is consumption: a Receipt adds stock, and a WriteOff (expiry, damage, loss, count correction,
        // return to supplier - the reason is free text) says nothing about how fast the clinic uses the item.
        var used = await db.StockMovements.AsNoTracking()
            .Where(m => m.Kind == MovementKind.Issue && m.CreatedAt >= since)
            .GroupBy(m => m.ItemId)
            .Select(g => new { ItemId = g.Key, Quantity = g.Sum(m => m.Quantity), Count = g.Count(), First = g.Min(m => m.CreatedAt) })
            .ToDictionaryAsync(x => x.ItemId, ct);

        return items.Select(i =>
        {
            var own = batches[i.Id].ToList();
            var onHand = own.Sum(b => b.Remaining);
            var u = used.GetValueOrDefault(i.Id);
            var f = StockForecast.Calculate(new ForecastInput(onHand, i.MinLevel, u?.Quantity ?? 0, u?.Count ?? 0,
                u is null ? null : ClinicTime.LocalDate(u.First, zone), today));
            return new StockForecastDto(i.Id, i.Name, i.Unit, onHand, i.MinLevel, u?.Quantity ?? 0, f.DailyUse, f.DaysLeft, f.SuggestedOrder,
                own.Where(b => b.ExpiresOn <= expiryLimit).Sum(b => b.Remaining), own.Min(b => b.ExpiresOn), f.Status);
        })
        .OrderBy(x => Urgency(x.Status)).ThenBy(x => x.DaysLeft ?? decimal.MaxValue).ThenBy(x => x.Name, StringComparer.CurrentCultureIgnoreCase)
        .ToList();
    }

    private static int Urgency(string status) => status switch
    {
        StockForecast.Out => 0,
        StockForecast.OrderNow => 1,
        StockForecast.OrderSoon => 2,
        StockForecast.NoData => 3,
        _ => 4,
    };
}
