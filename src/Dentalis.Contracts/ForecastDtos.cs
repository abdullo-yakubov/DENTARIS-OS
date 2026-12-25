namespace Dentalis.Contracts;

/// <summary>Forecast of one stock item. Null rates mean "not enough data"; <see cref="Status"/> is out | order_now | order_soon | ok | no_data.</summary>
public sealed record StockForecastDto(
    Guid ItemId, string Name, string Unit, decimal OnHand, decimal MinQuantity, decimal UsedLast90Days,
    decimal? DailyUse, decimal? DaysLeft, decimal? SuggestedOrder, decimal ExpiringQuantity, DateOnly? NearestExpiry, string Status);
