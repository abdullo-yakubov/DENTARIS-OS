using System.Net;
using System.Text.Json;
using Tabassum.Domain.Inventory;
using Tabassum.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Tabassum.IntegrationTests;

[Collection("api")]
public class StockForecastTests(TabassumFactory f)
{
    private const string Url = "/api/inventory/forecast";

    private static async Task<Guid> ItemAsync(ApiClient c, string name = "Anaesthetic", decimal min = 5)
    {
        var r = await c.ReadAsync<JsonElement>(await c.PostAsync("/api/inventory/items", new { name, unit = "pcs", minLevel = min }));
        return r.GetProperty("id").GetGuid();
    }

    private static async Task<Guid> ReceiveAsync(ApiClient c, Guid item, decimal qty, int? expiresInDays = null)
    {
        var expiresOn = expiresInDays is { } d ? DateOnly.FromDateTime(DateTime.UtcNow).AddDays(d).ToString("yyyy-MM-dd") : null;
        var r = await c.ReadAsync<JsonElement>(await c.PostAsync($"/api/inventory/items/{item}/receive",
            new { batchNumber = Guid.NewGuid().ToString("N")[..8], expiresOn, quantity = qty, unitCost = 1m }));
        return r.GetProperty("id").GetGuid();
    }

    private static async Task IssueAsync(ApiClient c, Guid item, decimal qty) =>
        Assert.Equal(HttpStatusCode.OK, (await c.PostAsync($"/api/inventory/items/{item}/issue", new { quantity = qty })).StatusCode);

    // The API stamps "now"; history and expiry are moved into the past directly in the test database.
    private async Task WithDbAsync(Func<TabassumDbContext, Task> action)
    {
        using var scope = f.Services.CreateScope();
        await action(scope.ServiceProvider.GetRequiredService<TabassumDbContext>());
    }

    private Task BackdateIssuesAsync(Guid item, int days) => WithDbAsync(db => db.StockMovements.IgnoreQueryFilters()
        .Where(m => m.ItemId == item && m.Kind == MovementKind.Issue)
        .ExecuteUpdateAsync(s => s.SetProperty(m => m.CreatedAt, DateTimeOffset.UtcNow.AddDays(-days))));

    private static async Task<JsonElement> RowAsync(ApiClient c, Guid item) =>
        (await c.ReadAsync<JsonElement>(await c.GetAsync(Url))).EnumerateArray().Single(x => x.GetProperty("itemId").GetGuid() == item);

    private static decimal Number(JsonElement row, string name) => row.GetProperty(name).GetDecimal();

    [Fact]
    public async Task Forecast_counts_only_issues_as_consumption()
    {
        var (owner, _) = await Seed.RegisterOwnerAsync(f);
        var item = await ItemAsync(owner);
        var batch = await ReceiveAsync(owner, item, 100);
        for (var i = 0; i < 3; i++) await IssueAsync(owner, item, 10);
        Assert.Equal(HttpStatusCode.OK, (await owner.PostAsync($"/api/inventory/items/{item}/batches/{batch}/write-off", new { quantity = 20, reason = "Damaged" })).StatusCode);

        var fresh = await RowAsync(owner, item);
        Assert.Equal("no_data", fresh.GetProperty("status").GetString());
        Assert.Equal(JsonValueKind.Null, fresh.GetProperty("dailyUse").ValueKind);

        await BackdateIssuesAsync(item, 30);
        var row = await RowAsync(owner, item);
        Assert.Equal(30, Number(row, "usedLast90Days"));
        Assert.Equal(50, Number(row, "onHand"));
        Assert.Equal(1, Number(row, "dailyUse"));
        Assert.Equal(50, Number(row, "daysLeft"));
        Assert.Equal(0, Number(row, "suggestedOrder"));
        Assert.Equal("ok", row.GetProperty("status").GetString());

        await BackdateIssuesAsync(item, 120); // outside the window
        Assert.Equal(0, Number(await RowAsync(owner, item), "usedLast90Days"));
    }

    [Fact]
    public async Task Expired_batches_are_not_usable_and_expiring_ones_are_reported()
    {
        var (owner, _) = await Seed.RegisterOwnerAsync(f);
        var item = await ItemAsync(owner);
        var expired = await ReceiveAsync(owner, item, 40, expiresInDays: 10);
        await ReceiveAsync(owner, item, 3, expiresInDays: 20);
        await ReceiveAsync(owner, item, 1, expiresInDays: 200);
        var yesterday = DateOnly.FromDateTime(DateTime.UtcNow).AddDays(-1);
        await WithDbAsync(db => db.StockBatches.IgnoreQueryFilters().Where(b => b.Id == expired)
            .ExecuteUpdateAsync(s => s.SetProperty(b => b.ExpiresOn, yesterday)));

        var row = await RowAsync(owner, item);
        Assert.Equal(4, Number(row, "onHand"));
        Assert.Equal(3, Number(row, "expiringQuantity"));
        Assert.Equal("order_now", row.GetProperty("status").GetString());
    }

    [Fact]
    public async Task Forecast_is_tenant_isolated_and_needs_inventory_read()
    {
        var (a, _) = await Seed.RegisterOwnerAsync(f);
        var (b, _) = await Seed.RegisterOwnerAsync(f);
        await ItemAsync(a);
        Assert.Equal(0, (await b.ReadAsync<JsonElement>(await b.GetAsync(Url))).GetArrayLength());
        Assert.Equal(HttpStatusCode.Unauthorized, (await f.NewClient().GetAsync(Url)).StatusCode);

        var (_, email) = await Seed.CreateUserAsync(a, "Receptionist");
        var receptionist = f.NewClient();
        await receptionist.LoginAsync(email, Seed.Password);
        Assert.Equal(HttpStatusCode.Forbidden, (await receptionist.GetAsync(Url)).StatusCode);
        var (_, dentistEmail) = await Seed.CreateUserAsync(a, "Dentist");
        var dentist = f.NewClient();
        await dentist.LoginAsync(dentistEmail, Seed.Password);
        Assert.Equal(HttpStatusCode.OK, (await dentist.GetAsync(Url)).StatusCode);
    }
}
