using System.Net;
using System.Text.Json;

namespace Tabassum.IntegrationTests;

[Collection("api")]
public class InventoryTests(TabassumFactory f)
{
    private static async Task<Guid> ItemAsync(ApiClient c, decimal min = 5)
    {
        var r = await c.ReadAsync<JsonElement>(await c.PostAsync("/api/inventory/items", new { name = "Composite A2", unit = "pcs", minLevel = min }));
        return r.GetProperty("id").GetGuid();
    }

    private static Task<HttpResponseMessage> Receive(ApiClient c, Guid item, string batch, string? exp, decimal qty) =>
        c.PostAsync($"/api/inventory/items/{item}/receive", new { batchNumber = batch, expiresOn = exp, quantity = qty, unitCost = 2.5m });

    [Fact]
    public async Task Issue_follows_FEFO_skips_expired_and_conflicts_on_shortage()
    {
        var (owner, _) = await Seed.RegisterOwnerAsync(f);
        var item = await ItemAsync(owner);
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        Assert.Equal(HttpStatusCode.Created, (await Receive(owner, item, "LATE", today.AddDays(200).ToString("yyyy-MM-dd"), 10)).StatusCode);
        Assert.Equal(HttpStatusCode.Created, (await Receive(owner, item, "SOON", today.AddDays(30).ToString("yyyy-MM-dd"), 4)).StatusCode);
        // an already expired batch cannot be received at all
        Assert.Equal(HttpStatusCode.BadRequest, (await Receive(owner, item, "OLD", today.AddDays(-5).ToString("yyyy-MM-dd"), 7)).StatusCode);

        Assert.Equal(HttpStatusCode.OK, (await owner.PostAsync($"/api/inventory/items/{item}/issue", new { quantity = 6, reason = "Visit" })).StatusCode);
        var batches = (await owner.ReadAsync<JsonElement>(await owner.GetAsync($"/api/inventory/items/{item}/batches"))).EnumerateArray().ToList();
        decimal Rem(string n) => batches.Single(b => b.GetProperty("batchNumber").GetString() == n).GetProperty("remaining").GetDecimal();
        Assert.Equal(0, Rem("SOON"));   // earliest valid batch drained first
        Assert.Equal(8, Rem("LATE"));

        // only 8 units remain
        Assert.Equal(HttpStatusCode.Conflict, (await owner.PostAsync($"/api/inventory/items/{item}/issue", new { quantity = 9 })).StatusCode);
    }

    [Fact]
    public async Task WriteOff_requires_reason_and_movement_log_is_append_only()
    {
        var (owner, _) = await Seed.RegisterOwnerAsync(f);
        var item = await ItemAsync(owner);
        var b = await owner.ReadAsync<JsonElement>(await Receive(owner, item, "B1", null, 10));
        var batch = b.GetProperty("id").GetGuid();
        var url = $"/api/inventory/items/{item}/batches/{batch}/write-off";
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PostAsync(url, new { quantity = 2, reason = "" })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await owner.PostAsync(url, new { quantity = 2, reason = "Damaged" })).StatusCode);
        var moves = (await owner.ReadAsync<JsonElement>(await owner.GetAsync($"/api/inventory/items/{item}/movements"))).EnumerateArray().ToList();
        Assert.Contains(moves, m => m.GetProperty("reason").GetString() == "Damaged");
        Assert.Equal(2, moves.Count); // receipt + write-off
    }

    [Fact]
    public async Task Stock_is_tenant_isolated_and_permissions_apply()
    {
        var (a, _) = await Seed.RegisterOwnerAsync(f);
        var (b, _) = await Seed.RegisterOwnerAsync(f);
        var item = await ItemAsync(a);
        Assert.Equal(HttpStatusCode.NotFound, (await b.GetAsync($"/api/inventory/items/{item}/batches")).StatusCode);
        var list = await b.ReadAsync<JsonElement>(await b.GetAsync("/api/inventory/items"));
        Assert.Equal(0, list.GetArrayLength());

        var (_, email) = await Seed.CreateUserAsync(a, "Receptionist");
        var rec = f.NewClient();
        await rec.LoginAsync(email, Seed.Password);
        Assert.Equal(HttpStatusCode.Forbidden, (await rec.GetAsync("/api/inventory/items")).StatusCode);
        var (_, dEmail) = await Seed.CreateUserAsync(a, "Dentist");
        var d = f.NewClient();
        await d.LoginAsync(dEmail, Seed.Password);
        Assert.Equal(HttpStatusCode.OK, (await d.GetAsync("/api/inventory/items")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await d.PostAsync("/api/inventory/items", new { name = "x", unit = "pcs", minLevel = 1 })).StatusCode);
    }
}
