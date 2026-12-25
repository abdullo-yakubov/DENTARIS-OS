using System.Net;
using System.Text.Json;

namespace Tabassum.IntegrationTests;

[Collection("api")]
public class CashTests(TabassumFactory f)
{
    private static object Lines(decimal price) => new[] { new { description = "Consultation", quantity = 2m, unitPrice = price, tooth = (int?)null } };

    [Fact]
    public async Task Shift_reconciles_cash_only_and_closed_shift_is_immutable()
    {
        var (o, _) = await Seed.RegisterOwnerAsync(f);
        var patient = await Seed.CreatePatientAsync(o);
        var inv = (await o.ReadAsync<JsonElement>(await o.PostAsync("/api/invoices", new { patientId = patient, lines = Lines(50m) }))).GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.OK, (await o.PostAsync($"/api/invoices/{inv}/issue")).StatusCode);

        // no shift yet: cash expense and close are rejected, a card expense is fine
        Assert.Equal(HttpStatusCode.Conflict, (await o.PostAsync("/api/cash/expenses", new { category = "Supplies", amount = 5m, method = "Cash", description = "x" })).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await o.PostAsync("/api/cash/close", new { countedAmount = 0m })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await o.PostAsync("/api/cash/open", new { openingAmount = -1m })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await o.PostAsync("/api/cash/open", new { openingAmount = 1.005m })).StatusCode);

        var open = await o.ReadAsync<JsonElement>(await o.PostAsync("/api/cash/open", new { openingAmount = 100m }));
        var shiftId = open.GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.Conflict, (await o.PostAsync("/api/cash/open", new { openingAmount = 1m })).StatusCode);

        Assert.Equal(HttpStatusCode.OK, (await o.PostAsync($"/api/invoices/{inv}/payments", new { amount = 60m, method = "Cash", idempotencyKey = "c1" })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await o.PostAsync($"/api/invoices/{inv}/payments", new { amount = 40m, method = "Card", idempotencyKey = "c2" })).StatusCode);
        var exp = await o.ReadAsync<JsonElement>(await o.PostAsync("/api/cash/expenses", new { category = "Supplies", amount = 15.50m, method = "Cash", description = "Gloves" }));
        var expId = exp.GetProperty("id").GetGuid();
        Assert.Equal(shiftId, exp.GetProperty("shiftId").GetGuid());
        Assert.Equal(HttpStatusCode.BadRequest, (await o.PostAsync("/api/cash/expenses", new { category = "Nope", amount = 1m, method = "Cash", description = "x" })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await o.PostAsync("/api/cash/expenses", new { category = "Rent", amount = 0m, method = "Cash", description = "x" })).StatusCode);

        var live = await o.ReadAsync<JsonElement>(await o.GetAsync("/api/cash/current"));
        Assert.Equal(144.50m, live.GetProperty("expectedAmount").GetDecimal()); // 100 + 60 cash - 15.50; the card payment is not cash

        var closed = await o.ReadAsync<JsonElement>(await o.PostAsync("/api/cash/close", new { countedAmount = 140m, note = "short" }));
        Assert.Equal(144.50m, closed.GetProperty("expectedAmount").GetDecimal());
        Assert.Equal(-4.50m, closed.GetProperty("difference").GetDecimal());
        Assert.Equal(HttpStatusCode.Conflict, (await o.PostAsync("/api/cash/close", new { countedAmount = 1m })).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await o.PostAsync($"/api/cash/expenses/{expId}/void", new { reason = "late" })).StatusCode); // reconciled shift
        var after = await o.GetAsync("/api/cash/current");
        Assert.Equal(HttpStatusCode.NoContent, after.StatusCode);

        // a later shift is independent; non-cash expenses need no shift and can be voided once, with a reason
        await o.PostAsync("/api/cash/open", new { openingAmount = 0m });
        var card = await o.ReadAsync<JsonElement>(await o.PostAsync("/api/cash/expenses", new { category = "Salary", amount = 300m, method = "Transfer", description = "Nurse" }));
        var cardId = card.GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.BadRequest, (await o.PostAsync($"/api/cash/expenses/{cardId}/void", new { reason = "" })).StatusCode);
        var voided = await o.ReadAsync<JsonElement>(await o.PostAsync($"/api/cash/expenses/{cardId}/void", new { reason = "Duplicate" }));
        Assert.True(voided.GetProperty("voided").GetBoolean());
        Assert.Equal(HttpStatusCode.Conflict, (await o.PostAsync($"/api/cash/expenses/{cardId}/void", new { reason = "again" })).StatusCode);
        Assert.Equal(2, (await o.ReadAsync<JsonElement>(await o.GetAsync("/api/cash/shifts"))).GetArrayLength());
    }

    [Fact]
    public async Task Cash_is_tenant_isolated_and_manager_is_read_only()
    {
        var (a, _) = await Seed.RegisterOwnerAsync(f);
        var (b, _) = await Seed.RegisterOwnerAsync(f);
        var shift = (await a.ReadAsync<JsonElement>(await a.PostAsync("/api/cash/open", new { openingAmount = 10m }))).GetProperty("id").GetGuid();
        var exp = (await a.ReadAsync<JsonElement>(await a.PostAsync("/api/cash/expenses", new { category = "Rent", amount = 1m, method = "Cash", description = "r" }))).GetProperty("id").GetGuid();

        Assert.Equal(HttpStatusCode.NoContent, (await b.GetAsync("/api/cash/current")).StatusCode);
        Assert.Equal(0, (await b.ReadAsync<JsonElement>(await b.GetAsync("/api/cash/shifts"))).GetArrayLength());
        Assert.Equal(0, (await b.ReadAsync<JsonElement>(await b.GetAsync("/api/cash/expenses"))).GetArrayLength());
        Assert.Equal(HttpStatusCode.NotFound, (await b.PostAsync($"/api/cash/expenses/{exp}/void", new { reason = "x" })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await b.PostAsync("/api/cash/open", new { openingAmount = 5m })).StatusCode); // B has its own shift

        var (_, mEmail) = await Seed.CreateUserAsync(a, "Manager");
        var mgr = f.NewClient(); await mgr.LoginAsync(mEmail, Seed.Password);
        Assert.Equal(HttpStatusCode.OK, (await mgr.GetAsync("/api/cash/shifts")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await mgr.PostAsync("/api/cash/close", new { countedAmount = 1m })).StatusCode);
        var (_, dEmail) = await Seed.CreateUserAsync(a, "Dentist");
        var dentist = f.NewClient(); await dentist.LoginAsync(dEmail, Seed.Password);
        Assert.Equal(HttpStatusCode.Forbidden, (await dentist.GetAsync("/api/cash/current")).StatusCode);
        _ = shift;
    }
}
