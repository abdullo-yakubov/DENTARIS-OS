using System.IO.Compression;
using System.Net;
using System.Text.Json;
using System.Text.RegularExpressions;
using Dentalis.Application.Scheduling;
using Dentalis.Domain.Scheduling;
using Dentalis.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Dentalis.IntegrationTests;

[Collection("api")]
public class ReportTests(DentalisFactory f)
{
    private static readonly TimeZoneInfo Zone = TimeZoneInfo.FindSystemTimeZoneById("Asia/Dushanbe");
    private static readonly string[] AllKeys = ["debts", "receipts", "revenue", "patients", "schedule", "funnel", "stock"];

    private static DateOnly Today => ClinicTime.LocalDate(DateTimeOffset.UtcNow, Zone);
    private static DateTimeOffset Local(DateOnly date, int hour, int minute = 0) => ClinicTime.ToUtc(date, new TimeOnly(hour, minute), Zone);
    private static string Iso(DateOnly date) => date.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture);

    private async Task DbAsync(Func<DentalisDbContext, Task> action)
    {
        using var scope = f.Services.CreateScope();
        await action(scope.ServiceProvider.GetRequiredService<DentalisDbContext>());
    }

    private static async Task<Guid> InvoiceAsync(ApiClient c, Guid patient, decimal total)
    {
        var lines = new[] { new { description = "Consultation", quantity = 1m, unitPrice = total, tooth = (int?)null } };
        var created = await c.ReadAsync<JsonElement>(await c.PostAsync("/api/invoices", new { patientId = patient, lines }));
        var id = created.GetProperty("id").GetGuid();
        await c.ReadAsync<JsonElement>(await c.PostAsync($"/api/invoices/{id}/issue"));
        return id;
    }

    private static async Task<Guid> PayAsync(ApiClient c, Guid invoice, decimal amount, string method, string key)
    {
        var dto = await c.ReadAsync<JsonElement>(await c.PostAsync($"/api/invoices/{invoice}/payments", new { amount, method, idempotencyKey = key }));
        var payments = dto.GetProperty("payments");
        return payments.EnumerateArray().Single(p => p.GetProperty("amount").GetDecimal() == amount).GetProperty("id").GetGuid();
    }

    private Task IssuedAtAsync(Guid invoice, DateTimeOffset at) => DbAsync(db =>
        db.Invoices.IgnoreQueryFilters().Where(x => x.Id == invoice).ExecuteUpdateAsync(s => s.SetProperty(x => x.IssuedAt, at)));

    private Task PaidAtAsync(Guid payment, DateTimeOffset at) => DbAsync(db =>
        db.Payments.IgnoreQueryFilters().Where(x => x.Id == payment).ExecuteUpdateAsync(s => s.SetProperty(x => x.CreatedAt, at)));

    private static async Task<JsonElement> ReportAsync(ApiClient c, string url) => await c.ReadAsync<JsonElement>(await c.GetAsync(url));

    private static decimal Kpi(JsonElement report, string key) =>
        report.GetProperty("kpis").EnumerateArray().Single(k => k.GetProperty("key").GetString() == key).GetProperty("value").GetDecimal();

    private static JsonElement Table(JsonElement report, string key) =>
        report.GetProperty("tables").EnumerateArray().Single(t => t.GetProperty("key").GetString() == key);

    private static decimal[] Numbers(JsonElement row, int skip) => row.EnumerateArray().Skip(skip).Select(x => x.GetDecimal()).ToArray();

    [Fact]
    public async Task Debts_are_aged_from_the_ledger_as_of_the_date_and_match_the_dashboard()
    {
        var (o, _) = await Seed.RegisterOwnerAsync(f);
        var patient = await Seed.CreatePatientAsync(o);

        var old = await InvoiceAsync(o, patient, 200m);
        await PaidAtAsync(await PayAsync(o, old, 50m, "Cash", "d1"), Local(Today.AddDays(-30), 12));
        await IssuedAtAsync(old, Local(Today.AddDays(-45), 12));

        var fresh = await InvoiceAsync(o, patient, 200m);
        var mistake = await PayAsync(o, fresh, 200m, "Card", "d2");
        await o.ReadAsync<JsonElement>(await o.PostAsync($"/api/invoices/{fresh}/payments/{mistake}/reverse", new { reason = "Entered twice", idempotencyKey = "d3" }));

        var voided = await InvoiceAsync(o, patient, 999m);
        await IssuedAtAsync(voided, Local(Today.AddDays(-100), 12));
        await o.ReadAsync<JsonElement>(await o.PostAsync($"/api/invoices/{voided}/void", new { reason = "Wrong patient" }));

        var now = await ReportAsync(o, "/api/reports/debts");
        Assert.Equal(350m, Kpi(now, "debt"));
        Assert.Equal(1m, Kpi(now, "debtors"));
        Assert.Equal(2m, Kpi(now, "openInvoices"));
        var row = Table(now, "debts").GetProperty("rows")[0];
        Assert.Equal(new[] { 200m, 0m, 150m, 0m, 0m, 350m }, Numbers(row, 3));

        var dashboard = await ReportAsync(o, "/api/analytics/overview");
        Assert.Equal(350m, dashboard.GetProperty("outstandingDebt").GetDecimal());

        // Before the payment and before the second invoice existed.
        var then = await ReportAsync(o, $"/api/reports/debts?asOf={Iso(Today.AddDays(-40))}");
        Assert.Equal(1199m, Kpi(then, "debt")); // 200 (age 5) + 999 (age 60, voided only today)
        Assert.Equal(new[] { 0m, 200m, 999m, 0m, 0m, 1199m }, Numbers(Table(then, "debts").GetProperty("rows")[0], 3));

        Assert.Equal(HttpStatusCode.BadRequest, (await o.GetAsync($"/api/reports/debts?asOf={Iso(Today.AddDays(1))}")).StatusCode);
    }

    [Fact]
    public async Task Receipts_split_days_at_clinic_midnight_and_show_refunds_separately()
    {
        var (o, _) = await Seed.RegisterOwnerAsync(f);
        var invoice = await InvoiceAsync(o, await Seed.CreatePatientAsync(o), 500m);
        var day = Today.AddDays(-5);

        await PaidAtAsync(await PayAsync(o, invoice, 30m, "Cash", "r1"), Local(day.AddDays(-1), 23, 50));
        var refunded = await PayAsync(o, invoice, 50m, "Card", "r2");
        await PaidAtAsync(refunded, Local(day, 0, 10)); // still the previous day in UTC
        await PaidAtAsync(await PayAsync(o, invoice, 20m, "Transfer", "r3"), Local(day, 12));
        await o.ReadAsync<JsonElement>(await o.PostAsync($"/api/invoices/{invoice}/payments/{refunded}/reverse",
            new { reason = "Refund", idempotencyKey = "r4" }));
        await DbAsync(db => db.Payments.IgnoreQueryFilters().Where(x => x.ReversesPaymentId == refunded)
            .ExecuteUpdateAsync(s => s.SetProperty(x => x.CreatedAt, Local(day, 15))));

        var report = await ReportAsync(o, $"/api/reports/receipts?from={Iso(day)}&to={Iso(day)}");

        Assert.Equal(70m, Kpi(report, "received"));
        Assert.Equal(50m, Kpi(report, "refunds"));
        Assert.Equal(20m, Kpi(report, "net"));
        Assert.Equal(2m, Kpi(report, "payments"));
        var net = report.GetProperty("kpis").EnumerateArray().Single(k => k.GetProperty("key").GetString() == "net");
        Assert.Equal(30m, net.GetProperty("previous").GetDecimal());
        Assert.Equal(-33.3m, net.GetProperty("changePercent").GetDecimal());
        var row = Table(report, "periods").GetProperty("rows")[0];
        Assert.Equal(Iso(day), row[0].GetString());
        Assert.Equal(new[] { 0m, 50m, 20m, 70m, 50m, 20m }, Numbers(row, 1)); // cash, card, transfer, received, refunds, net

        Assert.Equal(HttpStatusCode.BadRequest, (await o.GetAsync($"/api/reports/receipts?from={Iso(day)}&to={Iso(day.AddDays(-1))}")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await o.GetAsync($"/api/reports/receipts?from={Iso(day.AddDays(-731))}&to={Iso(day)}")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await o.GetAsync("/api/reports/receipts?groupBy=year")).StatusCode);
    }

    [Fact]
    public async Task Schedule_quality_counts_utilisation_cancellations_and_waiting()
    {
        var (o, _) = await Seed.RegisterOwnerAsync(f);
        var patient = await Seed.CreatePatientAsync(o);
        var (dentist, _) = await Seed.CreateUserAsync(o, "Dentist");
        var day = Today.AddDays(-10);

        async Task VisitAsync(int hourUtc, int minutes, AppointmentStatus status, int localHour, DateTimeOffset? arrived, DateTimeOffset? started)
        {
            var slot = Seed.Slot(3, hourUtc);
            var created = await o.PostAsync("/api/appointments", new { patientId = patient, dentistId = dentist, startsAt = slot, durationMinutes = minutes });
            Assert.Equal(HttpStatusCode.Created, created.StatusCode);
            var start = Local(day, localHour);
            await DbAsync(db => db.Appointments.IgnoreQueryFilters().Where(x => x.PatientId == patient && x.StartsAt == slot)
                .ExecuteUpdateAsync(s => s
                    .SetProperty(x => x.StartsAt, start)
                    .SetProperty(x => x.EndsAt, start.AddMinutes(minutes))
                    .SetProperty(x => x.Status, status)
                    .SetProperty(x => x.ArrivedAt, arrived)
                    .SetProperty(x => x.StartedAt, started)));
        }

        await VisitAsync(4, 60, AppointmentStatus.Completed, 9, Local(day, 8, 55), Local(day, 9, 5));
        await VisitAsync(5, 30, AppointmentStatus.Cancelled, 10, null, null);
        await VisitAsync(6, 60, AppointmentStatus.NoShow, 11, null, null);

        var report = await ReportAsync(o, $"/api/reports/schedule?from={Iso(day)}&to={Iso(day)}");

        Assert.Equal(3m, Kpi(report, "visits"));
        Assert.Equal(11m, Kpi(report, "utilisation")); // 60 of 540 minutes
        Assert.Equal(33m, Kpi(report, "cancelRate"));
        Assert.Equal(33m, Kpi(report, "noShowRate"));
        Assert.Equal(10m, Kpi(report, "avgWait"));
        Assert.Equal(100m, Kpi(report, "arrivedOnTime"));
        Assert.Equal(100m, Kpi(report, "startedOnTime"));
        var row = Table(report, "dentists").GetProperty("rows")[0];
        Assert.Equal(new[] { 3m, 1m, 1m, 1m, 1m, 9m, 11m, 10m }, Numbers(row, 1));
    }

    [Theory]
    [InlineData("Dentist", new[] { "patients", "schedule", "funnel", "stock" })]
    [InlineData("Receptionist", new[] { "debts", "receipts", "revenue", "patients", "schedule" })]
    [InlineData("Manager", new[] { "debts", "receipts", "revenue", "patients", "schedule", "stock" })]
    [InlineData("Administrator", new[] { "debts", "receipts", "revenue", "patients", "schedule", "stock" })]
    public async Task Each_role_sees_and_exports_only_its_reports(string role, string[] allowed)
    {
        var (owner, _) = await Seed.RegisterOwnerAsync(f);
        var (_, email) = await Seed.CreateUserAsync(owner, role);
        var c = f.NewClient();
        Assert.Equal(HttpStatusCode.OK, (await c.LoginAsync(email, Seed.Password)).StatusCode);

        var catalogue = await ReportAsync(c, "/api/reports");
        Assert.Equal(allowed.Order(), catalogue.EnumerateArray().Select(x => x.GetProperty("key").GetString()!).Order());

        foreach (var key in AllKeys)
        {
            var expected = allowed.Contains(key) ? HttpStatusCode.OK : HttpStatusCode.Forbidden;
            Assert.Equal(expected, (await c.GetAsync($"/api/reports/{key}")).StatusCode);
            Assert.Equal(expected, (await c.GetAsync($"/api/reports/{key}/xlsx")).StatusCode);
        }
    }

    [Fact]
    public async Task Reports_never_show_another_organization()
    {
        var (a, _) = await Seed.RegisterOwnerAsync(f);
        var invoice = await InvoiceAsync(a, await Seed.CreatePatientAsync(a), 100m);
        await PayAsync(a, invoice, 40m, "Cash", "t1");
        var (b, _) = await Seed.RegisterOwnerAsync(f);

        var debts = await ReportAsync(b, "/api/reports/debts");
        Assert.Equal(0m, Kpi(debts, "debt"));
        Assert.Equal(0, Table(debts, "debts").GetProperty("rows").GetArrayLength());
        Assert.Equal(0m, Kpi(await ReportAsync(b, "/api/reports/receipts"), "received"));
        Assert.Equal(0m, Kpi(await ReportAsync(b, "/api/reports/revenue"), "billed"));
        Assert.Equal(0m, Kpi(await ReportAsync(b, "/api/reports/patients"), "newPatients"));
    }

    [Fact]
    public async Task Export_has_typed_cells_defuses_formulas_and_is_audited()
    {
        var (o, _) = await Seed.RegisterOwnerAsync(f);
        var patient = await Seed.CreatePatientAsync(o, last: "=HYPERLINK(1)");
        await InvoiceAsync(o, patient, 150m);

        var response = await o.GetAsync("/api/reports/debts/xlsx?lang=en");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var zip = new ZipArchive(new MemoryStream(await response.Content.ReadAsByteArrayAsync()));
        using var reader = new StreamReader(zip.GetEntry("xl/worksheets/sheet2.xml")!.Open());
        var xml = await reader.ReadToEndAsync();

        Assert.DoesNotContain("<f>", xml);
        Assert.Matches(new Regex("s=\"4\" t=\"inlineStr\"><is><t xml:space=\"preserve\">=HYPERLINK"), xml);
        Assert.Matches(new Regex("s=\"1\"><v>150(\\.0+)?</v>"), xml);
        Assert.Contains("reports.exported", await (await o.GetAsync("/api/audit")).Content.ReadAsStringAsync());
    }
}
