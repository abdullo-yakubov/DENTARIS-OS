using Dentalis.Application.Inventory;

namespace Dentalis.UnitTests;

public class StockForecastTests
{
    private static readonly DateOnly Today = new(2026, 6, 30);

    private static ForecastResult Run(decimal stock, decimal min = 0, decimal used = 90, int count = 3, int? daysAgo = 90) =>
        StockForecast.Calculate(new ForecastInput(stock, min, used, count, daysAgo is { } d ? Today.AddDays(-d) : null, Today));

    [Fact] public void Rate_days_and_order_from_full_window()
    {
        var r = Run(stock: 25, min: 5); // 1 per day
        Assert.Equal(1m, r.DailyUse);
        Assert.Equal(25m, r.DaysLeft);
        Assert.Equal(10m, r.SuggestedOrder); // 30 + 5 - 25
        Assert.Equal(StockForecast.Ok, r.Status);
    }

    [Theory]
    [InlineData(0, "out")]
    [InlineData(7, "order_now")]
    [InlineData(7.9, "order_now")] // days are floored
    [InlineData(8, "order_soon")]
    [InlineData(21, "order_soon")]
    [InlineData(22, "ok")]
    public void Status_thresholds_by_days_left(double stock, string expected) => Assert.Equal(expected, Run((decimal)stock).Status);

    [Fact] public void Below_minimum_is_order_now_but_equal_is_not()
    {
        Assert.Equal(StockForecast.OrderNow, Run(stock: 49, min: 50).Status);
        Assert.Equal(StockForecast.Ok, Run(stock: 50, min: 50).Status);
    }

    [Theory]
    [InlineData(2, 90)]
    [InlineData(3, 13)]
    public void Short_history_has_no_rates(int count, int daysAgo)
    {
        var r = Run(stock: 100, count: count, daysAgo: daysAgo);
        Assert.Null(r.DailyUse);
        Assert.Null(r.DaysLeft);
        Assert.Null(r.SuggestedOrder);
        Assert.Equal(StockForecast.NoData, r.Status);
    }

    [Fact] public void Fourteen_days_and_three_movements_are_enough() => Assert.NotNull(Run(stock: 100, used: 14, daysAgo: 14).DailyUse);

    [Fact] public void Without_data_out_and_below_minimum_still_apply()
    {
        Assert.Equal(StockForecast.Out, Run(stock: 0, used: 0, count: 0, daysAgo: null).Status);
        Assert.Equal(StockForecast.OrderNow, Run(stock: 1, min: 5, used: 0, count: 0, daysAgo: null).Status);
        Assert.Equal(StockForecast.NoData, Run(stock: 5, min: 5, used: 0, count: 0, daysAgo: null).Status);
    }

    [Fact] public void History_is_capped_at_the_window() => Assert.Equal(1m, Run(stock: 10, daysAgo: 200).DailyUse);

    [Fact] public void Order_rounds_up_and_is_never_negative()
    {
        Assert.Equal(4m, Run(stock: 0, used: 10, daysAgo: 90).SuggestedOrder); // 3.33.. -> 4
        Assert.Equal(1m, Run(stock: 29.5m).SuggestedOrder);
        Assert.Equal(0m, Run(stock: 500).SuggestedOrder);
    }

    [Fact] public void Exact_ratio_does_not_lose_a_day() => Assert.Equal(21m, Run(stock: 7, used: 30, daysAgo: 90).DaysLeft);
}
