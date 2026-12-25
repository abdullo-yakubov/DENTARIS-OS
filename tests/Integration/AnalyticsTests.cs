using System.Globalization;
using System.Text.Json;
using Tabassum.Application.Scheduling;
using Tabassum.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Tabassum.IntegrationTests;

[Collection("api")]
public class AnalyticsTests(TabassumFactory f)
{
    private static readonly TimeZoneInfo Zone = TimeZoneInfo.FindSystemTimeZoneById("Asia/Dushanbe");

    [Fact]
    public async Task Months_are_those_of_the_clinic_time_zone()
    {
        var (o, _) = await Seed.RegisterOwnerAsync(f);
        var patient = await Seed.CreatePatientAsync(o);
        var lines = new[] { new { description = "Consultation", quantity = 1m, unitPrice = 200m, tooth = (int?)null } };
        var created = await o.ReadAsync<JsonElement>(await o.PostAsync("/api/invoices", new { patientId = patient, lines }));
        var invoice = created.GetProperty("id").GetGuid();
        await o.ReadAsync<JsonElement>(await o.PostAsync($"/api/invoices/{invoice}/issue"));
        await o.ReadAsync<JsonElement>(await o.PostAsync($"/api/invoices/{invoice}/payments", new { amount = 30m, method = "Cash", idempotencyKey = "a1" }));
        await o.ReadAsync<JsonElement>(await o.PostAsync($"/api/invoices/{invoice}/payments", new { amount = 50m, method = "Cash", idempotencyKey = "a2" }));

        var today = ClinicTime.LocalDate(DateTimeOffset.UtcNow, Zone);
        var first = new DateOnly(today.Year, today.Month, 1);
        var justAfter = ClinicTime.ToUtc(first, new TimeOnly(0, 30), Zone); // previous month in UTC
        var justBefore = ClinicTime.ToUtc(first.AddDays(-1), new TimeOnly(23, 30), Zone);
        using (var scope = f.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<TabassumDbContext>();
            await db.Invoices.IgnoreQueryFilters().Where(x => x.Id == invoice).ExecuteUpdateAsync(s => s.SetProperty(x => x.IssuedAt, justAfter));
            await db.Payments.IgnoreQueryFilters().Where(x => x.InvoiceId == invoice && x.Amount == 30m).ExecuteUpdateAsync(s => s.SetProperty(x => x.CreatedAt, justBefore));
            await db.Payments.IgnoreQueryFilters().Where(x => x.InvoiceId == invoice && x.Amount == 50m).ExecuteUpdateAsync(s => s.SetProperty(x => x.CreatedAt, justAfter));
        }

        var overview = await o.ReadAsync<JsonElement>(await o.GetAsync("/api/analytics/overview?months=2"));

        var revenue = overview.GetProperty("revenue");
        Assert.Equal(first.AddMonths(-1).ToString("yyyy-MM", CultureInfo.InvariantCulture), revenue[0].GetProperty("month").GetString());
        Assert.Equal(0m, revenue[0].GetProperty("billed").GetDecimal());
        Assert.Equal(30m, revenue[0].GetProperty("collected").GetDecimal());
        Assert.Equal(200m, revenue[1].GetProperty("billed").GetDecimal());
        Assert.Equal(50m, revenue[1].GetProperty("collected").GetDecimal());
        Assert.Equal(120m, overview.GetProperty("outstandingDebt").GetDecimal());
        Assert.Equal(1, overview.GetProperty("openInvoices").GetInt32());
    }
}
