using System.Net;
using System.Text.Json;

namespace Tabassum.IntegrationTests;

[Collection("api")]
public class FinanceTests(TabassumFactory f)
{
    private static object Lines(decimal price = 100m) => new[] { new { description = "Consultation", quantity = 2m, unitPrice = price, tooth = (int?)null } };

    private static async Task<(ApiClient Owner, Guid Patient, Guid Invoice)> IssuedInvoiceAsync(TabassumFactory f, decimal price = 100m)
    {
        var (owner, _) = await Seed.RegisterOwnerAsync(f);
        var patient = await Seed.CreatePatientAsync(owner);
        var created = await owner.ReadAsync<JsonElement>(await owner.PostAsync("/api/invoices", new { patientId = patient, lines = Lines(price) }));
        var id = created.GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.OK, (await owner.PostAsync($"/api/invoices/{id}/issue")).StatusCode);
        return (owner, patient, id);
    }

    [Fact]
    public async Task Totals_are_exact_decimals_and_payments_cannot_exceed_balance()
    {
        var (o, _, id) = await IssuedInvoiceAsync(f, 33.33m); // 2 x 33.33 = 66.66
        var inv = await o.ReadAsync<JsonElement>(await o.GetAsync($"/api/invoices/{id}"));
        Assert.Equal(66.66m, inv.GetProperty("total").GetDecimal());

        Assert.Equal(HttpStatusCode.Conflict, (await o.PostAsync($"/api/invoices/{id}/payments", new { amount = 70m, method = "Cash", idempotencyKey = "k-over" })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await o.PostAsync($"/api/invoices/{id}/payments", new { amount = 10.005m, method = "Cash", idempotencyKey = "k-dec" })).StatusCode);
        var paid = await o.ReadAsync<JsonElement>(await o.PostAsync($"/api/invoices/{id}/payments", new { amount = 66.66m, method = "Card", idempotencyKey = "k-full" }));
        Assert.Equal(0m, paid.GetProperty("balance").GetDecimal());
    }

    [Fact]
    public async Task Payment_is_idempotent_and_key_reuse_with_other_payload_conflicts()
    {
        var (o, _, id) = await IssuedInvoiceAsync(f);
        var body = new { amount = 50m, method = "Cash", idempotencyKey = "idem-1" };
        await o.ReadAsync<JsonElement>(await o.PostAsync($"/api/invoices/{id}/payments", body));
        var replay = await o.ReadAsync<JsonElement>(await o.PostAsync($"/api/invoices/{id}/payments", body));
        Assert.Equal(1, replay.GetProperty("payments").GetArrayLength());
        Assert.Equal(50m, replay.GetProperty("paid").GetDecimal());
        Assert.Equal(HttpStatusCode.Conflict, (await o.PostAsync($"/api/invoices/{id}/payments", new { amount = 60m, method = "Cash", idempotencyKey = "idem-1" })).StatusCode);
    }

    [Fact]
    public async Task Mistakes_are_corrected_by_reversal_rows_and_void_requires_zero_net()
    {
        var (o, _, id) = await IssuedInvoiceAsync(f);
        var paid = await o.ReadAsync<JsonElement>(await o.PostAsync($"/api/invoices/{id}/payments", new { amount = 80m, method = "Cash", idempotencyKey = "p1" }));
        var pid = paid.GetProperty("payments")[0].GetProperty("id").GetGuid();

        Assert.Equal(HttpStatusCode.Conflict, (await o.PostAsync($"/api/invoices/{id}/void", new { reason = "wrong patient" })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await o.PostAsync($"/api/invoices/{id}/payments/{pid}/reverse", new { reason = "", idempotencyKey = "r0" })).StatusCode);
        var rev = await o.ReadAsync<JsonElement>(await o.PostAsync($"/api/invoices/{id}/payments/{pid}/reverse", new { reason = "Entered twice", idempotencyKey = "r1" }));
        Assert.Equal(0m, rev.GetProperty("paid").GetDecimal());
        Assert.Equal(2, rev.GetProperty("payments").GetArrayLength()); // history kept, nothing edited
        Assert.Equal(HttpStatusCode.Conflict, (await o.PostAsync($"/api/invoices/{id}/payments/{pid}/reverse", new { reason = "again", idempotencyKey = "r2" })).StatusCode);

        var voided = await o.ReadAsync<JsonElement>(await o.PostAsync($"/api/invoices/{id}/void", new { reason = "wrong patient" }));
        Assert.Equal("Voided", voided.GetProperty("status").GetString());
        Assert.Equal(HttpStatusCode.Conflict, (await o.PostAsync($"/api/invoices/{id}/payments", new { amount = 10m, method = "Cash", idempotencyKey = "p2" })).StatusCode);
    }

    [Fact]
    public async Task Concurrent_payments_never_overpay()
    {
        var (o, _, id) = await IssuedInvoiceAsync(f); // total 200
        var calls = Enumerable.Range(0, 6).Select(i => o.PostAsync($"/api/invoices/{id}/payments", new { amount = 100m, method = "Cash", idempotencyKey = $"c{i}" })).ToArray();
        await Task.WhenAll(calls);
        var inv = await o.ReadAsync<JsonElement>(await o.GetAsync($"/api/invoices/{id}"));
        Assert.True(inv.GetProperty("paid").GetDecimal() <= 200m);
        Assert.True(inv.GetProperty("balance").GetDecimal() >= 0m);
    }

    [Fact]
    public async Task Invoices_are_tenant_isolated_and_permission_gated()
    {
        var (a, _, id) = await IssuedInvoiceAsync(f);
        var (b, _) = await Seed.RegisterOwnerAsync(f);
        Assert.Equal(HttpStatusCode.NotFound, (await b.GetAsync($"/api/invoices/{id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await b.PostAsync($"/api/invoices/{id}/payments", new { amount = 1m, method = "Cash", idempotencyKey = "x" })).StatusCode);
        var list = await b.ReadAsync<JsonElement>(await b.GetAsync("/api/invoices"));
        Assert.Equal(0, list.GetArrayLength());

        // Dentists have no finance access; managers can read but not write.
        var (_, dEmail) = await Seed.CreateUserAsync(a, "Dentist");
        var dentist = f.NewClient(); await dentist.LoginAsync(dEmail, Seed.Password);
        Assert.Equal(HttpStatusCode.Forbidden, (await dentist.GetAsync("/api/invoices")).StatusCode);
        var (_, mEmail) = await Seed.CreateUserAsync(a, "Manager");
        var mgr = f.NewClient(); await mgr.LoginAsync(mEmail, Seed.Password);
        Assert.Equal(HttpStatusCode.OK, (await mgr.GetAsync("/api/invoices")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await mgr.PostAsync($"/api/invoices/{id}/payments", new { amount = 1m, method = "Cash", idempotencyKey = "m" })).StatusCode);
    }

    [Fact]
    public async Task Anonymous_access_is_rejected()
    {
        var anon = f.NewClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await anon.GetAsync("/api/invoices")).StatusCode);
    }
}
