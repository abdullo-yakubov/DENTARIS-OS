using System.Net;
using System.Text.Json;
using Tabassum.Application.Scheduling;
using Tabassum.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Tabassum.IntegrationTests;

[Collection("api")]
public class PayrollTests(TabassumFactory f)
{
    private static readonly TimeZoneInfo Zone = TimeZoneInfo.FindSystemTimeZoneById("Asia/Dushanbe");

    private static DateOnly Today => ClinicTime.LocalDate(DateTimeOffset.UtcNow, Zone);
    private static DateOnly LastMonthStart => new DateOnly(Today.Year, Today.Month, 1).AddMonths(-1);
    private static DateOnly LastMonthEnd => new DateOnly(Today.Year, Today.Month, 1).AddDays(-1);
    private static object LastMonth => new { periodStart = LastMonthStart, periodEnd = LastMonthEnd, note = (string?)null };

    private sealed record Clinic(ApiClient Owner, ApiClient Dentist, Guid DentistId, Guid Patient);

    private async Task<Clinic> SetupAsync()
    {
        var (owner, _) = await Seed.RegisterOwnerAsync(f);
        var patient = await Seed.CreatePatientAsync(owner);
        var (id, email) = await Seed.CreateUserAsync(owner, "Dentist");
        var dentist = f.NewClient();
        Assert.Equal(HttpStatusCode.OK, (await dentist.LoginAsync(email, Seed.Password)).StatusCode);
        return new Clinic(owner, dentist, id, patient);
    }

    /// <summary>Performs one item through the API, then moves its completion into the last month.</summary>
    private async Task PerformAsync(Clinic c, decimal price)
    {
        var url = $"/api/patients/{c.Patient}/plans";
        var plan = await c.Dentist.ReadAsync<JsonElement>(await c.Dentist.PostAsync(url, new { title = "Secret plan title" }));
        var id = plan.GetProperty("id").GetGuid();
        var withItem = await c.Dentist.ReadAsync<JsonElement>(await c.Dentist.PostAsync($"{url}/{id}/items", new { description = "Secret filling", tooth = 36, price }));
        var item = withItem.GetProperty("items")[0].GetProperty("id").GetGuid();
        await c.Dentist.ReadAsync<JsonElement>(await c.Dentist.PostAsync($"{url}/{id}/propose"));
        await c.Dentist.ReadAsync<JsonElement>(await c.Dentist.PostAsync($"{url}/{id}/accept", new { consentGivenBy = "Patient" }));
        await c.Dentist.ReadAsync<JsonElement>(await c.Dentist.PostAsync($"{url}/{id}/items/{item}/complete"));

        using var scope = f.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<TabassumDbContext>();
        var at = ClinicTime.ToUtc(LastMonthStart.AddDays(9), new TimeOnly(12, 0), Zone);
        await db.TreatmentPlanItems.IgnoreQueryFilters().Where(i => i.Id == item).ExecuteUpdateAsync(s => s.SetProperty(i => i.DoneAt, at));
    }

    private static async Task<JsonElement> RuleAsync(Clinic c, decimal percent, decimal fixedAmount = 0) =>
        await c.Owner.ReadAsync<JsonElement>(await c.Owner.PostAsync("/api/payroll/rules",
            new { userId = c.DentistId, effectiveFrom = LastMonthStart.AddMonths(-2), percent, fixedAmount }));

    private static async Task<JsonElement> CreateRunAsync(Clinic c) =>
        await c.Owner.ReadAsync<JsonElement>(await c.Owner.PostAsync("/api/payroll/runs", LastMonth));

    [Fact]
    public async Task Calculation_adjustments_posting_and_reversal()
    {
        var c = await SetupAsync();
        await PerformAsync(c, 1000m);
        await RuleAsync(c, 30, 200);

        var created = await c.Owner.PostAsync("/api/payroll/runs", LastMonth);
        var text = await created.Content.ReadAsStringAsync();
        Assert.DoesNotContain("Secret", text); // totals only: no clinical text
        Assert.DoesNotContain("Rahimov", text);
        var run = await c.Owner.ReadAsync<JsonElement>(created);
        var url = $"/api/payroll/runs/{run.GetProperty("id").GetGuid()}";
        Assert.Equal(500m, run.GetProperty("total").GetDecimal());
        Assert.True(run.GetProperty("canPost").GetBoolean());

        // Adjustments survive recalculation.
        await c.Owner.ReadAsync<JsonElement>(await c.Owner.PostAsync($"{url}/adjustments", new { userId = c.DentistId, kind = "Bonus", amount = 50m, note = "extra shift" }));
        var deducted = await c.Owner.ReadAsync<JsonElement>(await c.Owner.PostAsync($"{url}/adjustments", new { userId = c.DentistId, kind = "Deduction", amount = 20m, note = "advance" }));
        Assert.Equal(530m, deducted.GetProperty("total").GetDecimal());
        Assert.Equal(HttpStatusCode.BadRequest, (await c.Owner.PostAsync($"{url}/adjustments", new { userId = c.DentistId, kind = "Work", amount = 1m, note = "x" })).StatusCode);

        // New work makes the draft stale: posting is refused until it is recalculated.
        await PerformAsync(c, 100m);
        var stale = await c.Owner.ReadAsync<JsonElement>(await c.Owner.GetAsync(url));
        Assert.True(stale.GetProperty("stale").GetBoolean());
        Assert.Equal(HttpStatusCode.Conflict, (await c.Owner.PostAsync($"{url}/post")).StatusCode);
        var recalculated = await c.Owner.ReadAsync<JsonElement>(await c.Owner.PostAsync($"{url}/recalculate"));
        Assert.Equal(560m, recalculated.GetProperty("total").GetDecimal());
        Assert.False(recalculated.GetProperty("stale").GetBoolean());

        var posted = await c.Owner.ReadAsync<JsonElement>(await c.Owner.PostAsync($"{url}/post"));
        Assert.Equal("Posted", posted.GetProperty("status").GetString());

        var lineId = posted.GetProperty("employees")[0].GetProperty("lines").EnumerateArray()
            .First(l => l.GetProperty("kind").GetString() == "Bonus").GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.Conflict, (await c.Owner.PostAsync($"{url}/recalculate")).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await c.Owner.PostAsync($"{url}/adjustments", new { userId = c.DentistId, kind = "Bonus", amount = 1m, note = "late" })).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await c.Owner.SendAsync(HttpMethod.Delete, $"{url}/adjustments/{lineId}")).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await c.Owner.PostAsync($"{url}/discard", new { reason = "no" })).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await c.Owner.PostAsync("/api/payroll/runs", LastMonth)).StatusCode);

        Assert.Equal(HttpStatusCode.BadRequest, (await c.Owner.PostAsync($"{url}/reverse", new { reason = " " })).StatusCode);
        var reversed = await c.Owner.ReadAsync<JsonElement>(await c.Owner.PostAsync($"{url}/reverse", new { reason = "Wrong percent" }));
        Assert.Equal("Reversed", reversed.GetProperty("status").GetString());
        Assert.Equal(530m, (await CreateRunAsync(c)).GetProperty("total").GetDecimal()); // 200 + 30% of 1100, adjustments belong to the old run
    }

    [Fact]
    public async Task Overlapping_periods_and_unfinished_periods_are_refused()
    {
        var c = await SetupAsync();
        await RuleAsync(c, 30, 100);
        await CreateRunAsync(c);
        var overlap = await c.Owner.PostAsync("/api/payroll/runs", new { periodStart = LastMonthEnd, periodEnd = Today });
        Assert.Equal(HttpStatusCode.Conflict, overlap.StatusCode);

        var current = await c.Owner.ReadAsync<JsonElement>(await c.Owner.PostAsync("/api/payroll/runs", new { periodStart = Today, periodEnd = Today }));
        Assert.False(current.GetProperty("canPost").GetBoolean());
        Assert.Equal("period_not_ended", current.GetProperty("postBlockedReason").GetString());
        Assert.Equal(HttpStatusCode.Conflict, (await c.Owner.PostAsync($"/api/payroll/runs/{current.GetProperty("id").GetGuid()}/post")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await c.Owner.PostAsync("/api/payroll/runs", new { periodStart = Today, periodEnd = Today.AddDays(-1) })).StatusCode);
    }

    [Theory]
    [InlineData("Receptionist")]
    [InlineData("Manager")]
    [InlineData("Dentist")]
    public async Task Payroll_is_closed_to_other_roles(string role)
    {
        var (owner, _) = await Seed.RegisterOwnerAsync(f);
        var (id, email) = await Seed.CreateUserAsync(owner, role);
        var client = f.NewClient();
        Assert.Equal(HttpStatusCode.OK, (await client.LoginAsync(email, Seed.Password)).StatusCode);

        Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync("/api/payroll/runs")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync("/api/payroll/employees")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsync("/api/payroll/runs", LastMonth)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsync("/api/payroll/rules",
            new { userId = id, effectiveFrom = LastMonthStart, percent = 100m, fixedAmount = 0m })).StatusCode);
    }

    [Fact]
    public async Task Payroll_is_isolated_between_organizations()
    {
        var a = await SetupAsync();
        await PerformAsync(a, 1000m);
        await RuleAsync(a, 30);
        var url = $"/api/payroll/runs/{(await CreateRunAsync(a)).GetProperty("id").GetGuid()}";

        var b = await SetupAsync();
        Assert.Empty((await b.Owner.ReadAsync<JsonElement>(await b.Owner.GetAsync("/api/payroll/runs"))).EnumerateArray());
        Assert.Equal(HttpStatusCode.NotFound, (await b.Owner.GetAsync(url)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await b.Owner.PostAsync($"{url}/post")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await b.Owner.PostAsync($"{url}/discard", new { reason = "x" })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await b.Owner.PostAsync("/api/payroll/rules",
            new { userId = a.DentistId, effectiveFrom = LastMonthStart, percent = 10m, fixedAmount = 0m })).StatusCode);
        var own = await CreateRunAsync(b); // same period in another organization does not overlap
        Assert.Equal(0m, own.GetProperty("total").GetDecimal());
    }

    [Fact]
    public async Task A_wrong_rule_is_replaced_by_a_new_version_with_a_reason()
    {
        var c = await SetupAsync();
        await PerformAsync(c, 1000m);
        await RuleAsync(c, 30);
        var from = LastMonthStart.AddMonths(-2);

        Assert.Equal(HttpStatusCode.Conflict, (await c.Owner.PostAsync("/api/payroll/rules",
            new { userId = c.DentistId, effectiveFrom = from, percent = 40m, fixedAmount = 0m })).StatusCode);
        var employee = await c.Owner.ReadAsync<JsonElement>(await c.Owner.PostAsync("/api/payroll/rules",
            new { userId = c.DentistId, effectiveFrom = from, percent = 40m, fixedAmount = 0m, reason = "Typed 30 instead of 40" }));

        var history = employee.GetProperty("history").EnumerateArray().ToList();
        Assert.Equal(2, history.Count);
        Assert.True(history.Single(h => h.GetProperty("percent").GetDecimal() == 30m).GetProperty("superseded").GetBoolean());
        Assert.Equal(400m, (await CreateRunAsync(c)).GetProperty("total").GetDecimal());
    }

    [Fact]
    public async Task Work_outside_plans_is_an_explicit_line_that_survives_recalculation()
    {
        var c = await SetupAsync();
        await RuleAsync(c, 30);
        var url = $"/api/payroll/runs/{(await CreateRunAsync(c)).GetProperty("id").GetGuid()}";

        await c.Owner.ReadAsync<JsonElement>(await c.Owner.PostAsync($"{url}/adjustments",
            new { userId = c.DentistId, kind = "ManualWork", amount = 200m, note = "urgent visit", workDate = LastMonthEnd }));
        var run = await c.Owner.ReadAsync<JsonElement>(await c.Owner.PostAsync($"{url}/recalculate"));
        Assert.Equal(60m, run.GetProperty("total").GetDecimal());
        Assert.False(run.GetProperty("stale").GetBoolean());
    }

    [Fact]
    public async Task Pay_by_money_received_needs_an_attribution_that_stays_in_its_organization()
    {
        var c = await SetupAsync();
        await c.Owner.ReadAsync<JsonElement>(await c.Owner.PostAsync("/api/payroll/rules",
            new { userId = c.DentistId, effectiveFrom = LastMonthStart, percent = 10m, fixedAmount = 0m, basis = "Payments" }));
        var invoice = await c.Owner.ReadAsync<JsonElement>(await c.Owner.PostAsync("/api/invoices",
            new { patientId = c.Patient, lines = new[] { new { description = "Service", quantity = 1m, unitPrice = 500m } } }));
        var id = invoice.GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.OK, (await c.Owner.PostAsync($"/api/invoices/{id}/issue")).StatusCode);
        await c.Owner.ReadAsync<JsonElement>(await c.Owner.PostAsync($"/api/invoices/{id}/payments", new { amount = 200m, method = "Card", idempotencyKey = "pay-1" }));

        var list = $"/api/payroll/attributions?from={Today:yyyy-MM-dd}&to={Today:yyyy-MM-dd}";
        var found = await c.Owner.ReadAsync<JsonElement>(await c.Owner.GetAsync(list));
        var line = found.GetProperty("invoices")[0].GetProperty("lines")[0].GetProperty("lineId").GetGuid();
        var body = new { invoiceLineId = line, dentistId = c.DentistId };

        var other = await SetupAsync();
        Assert.Empty((await other.Owner.ReadAsync<JsonElement>(await other.Owner.GetAsync(list))).GetProperty("invoices").EnumerateArray());
        Assert.Equal(HttpStatusCode.NotFound, (await other.Owner.SendAsync(HttpMethod.Put, "/api/payroll/attributions",
            new { invoiceLineId = line, dentistId = other.DentistId })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await c.Dentist.GetAsync(list)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await c.Dentist.SendAsync(HttpMethod.Put, "/api/payroll/attributions", body)).StatusCode);

        Assert.Equal(HttpStatusCode.NoContent, (await c.Owner.SendAsync(HttpMethod.Put, "/api/payroll/attributions", body)).StatusCode);
        var run = await c.Owner.ReadAsync<JsonElement>(await c.Owner.PostAsync("/api/payroll/runs", new { periodStart = Today, periodEnd = Today }));
        Assert.Equal(20m, run.GetProperty("total").GetDecimal());
    }

}
