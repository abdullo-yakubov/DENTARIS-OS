namespace Tabassum.Application.Inventory;

/// <summary>Everything the forecast of one item depends on. <see cref="UsableStock"/> excludes expired batches.</summary>
public readonly record struct ForecastInput(
    decimal UsableStock, decimal MinQuantity, decimal Consumed, int ConsumptionCount, DateOnly? FirstConsumption, DateOnly Today);

/// <summary>Rates are null when the history is too short to support them ("not enough data").</summary>
public readonly record struct ForecastResult(decimal? DailyUse, decimal? DaysLeft, decimal? SuggestedOrder, string Status);

/// <summary>Deterministic stock forecast: average daily use -> days left -> suggested order. No I/O, decimal only.</summary>
public static class StockForecast
{
    public const int WindowDays = 90;
    public const int MinConsumptionCount = 3;
    public const int MinHistoryDays = 14;
    public const int CoverDays = 30;
    public const int OrderNowDays = 7;
    public const int OrderSoonDays = 21;
    public const int ExpiryWarningDays = 60;

    public const string Out = "out";
    public const string OrderNow = "order_now";
    public const string OrderSoon = "order_soon";
    public const string Ok = "ok";
    public const string NoData = "no_data";

    public static ForecastResult Calculate(ForecastInput input)
    {
        var days = input.FirstConsumption is { } first ? Math.Min(input.Today.DayNumber - first.DayNumber, WindowDays) : 0;
        if (input.ConsumptionCount < MinConsumptionCount || days < MinHistoryDays || input.Consumed <= 0)
            return new ForecastResult(null, null, null, StatusOf(input, null) ?? NoData);

        // Multiply before dividing so that exact ratios stay exact (no 6.999... days).
        var daysLeft = Math.Floor(Math.Max(input.UsableStock, 0) * days / input.Consumed);
        var needed = input.Consumed * CoverDays / days + input.MinQuantity - input.UsableStock;
        return new ForecastResult(
            Math.Round(input.Consumed / days, 3, MidpointRounding.AwayFromZero),
            daysLeft,
            Math.Max(Math.Ceiling(needed), 0),
            StatusOf(input, daysLeft) ?? Ok);
    }

    /// <summary>The urgent status, or null when neither the stock level nor the remaining days call for an order.</summary>
    private static string? StatusOf(ForecastInput input, decimal? daysLeft)
    {
        if (input.UsableStock <= 0) return Out;
        if (input.UsableStock < input.MinQuantity || daysLeft <= OrderNowDays) return OrderNow;
        return daysLeft <= OrderSoonDays ? OrderSoon : null;
    }
}
