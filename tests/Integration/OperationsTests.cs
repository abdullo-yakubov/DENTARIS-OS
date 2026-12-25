using System.Net;
using System.Text.Json;

namespace Dentalis.IntegrationTests;

[Collection("api")]
public class OperationsTests(DentalisFactory f)
{
    [Fact]
    public async Task Equipment_service_and_sterilization_journal()
    {
        var (o, _) = await Seed.RegisterOwnerAsync(f);
        Assert.Equal(HttpStatusCode.BadRequest, (await o.PostAsync("/api/operations/equipment", new { name = "X", kind = "Nope" })).StatusCode);
        var past = DateTime.UtcNow.Date.AddDays(-1).ToString("yyyy-MM-dd");
        var auto = await o.ReadAsync<JsonElement>(await o.PostAsync("/api/operations/equipment", new { name = "Autoclave B", kind = "Autoclave", serialNumber = "SN-1", nextServiceOn = past }));
        var autoId = auto.GetProperty("id").GetGuid();
        Assert.True(auto.GetProperty("serviceDue").GetBoolean());
        var chair = await o.ReadAsync<JsonElement>(await o.PostAsync("/api/operations/equipment", new { name = "Unit 1", kind = "DentalUnit" }));

        var today = DateTime.UtcNow.Date.ToString("yyyy-MM-dd");
        var next = DateTime.UtcNow.Date.AddMonths(6).ToString("yyyy-MM-dd");
        Assert.Equal(HttpStatusCode.BadRequest, (await o.PostAsync($"/api/operations/equipment/{autoId}/service", new { doneOn = today, nextServiceOn = past })).StatusCode);
        var serviced = await o.ReadAsync<JsonElement>(await o.PostAsync($"/api/operations/equipment/{autoId}/service", new { doneOn = today, nextServiceOn = next }));
        Assert.False(serviced.GetProperty("serviceDue").GetBoolean());

        // only an autoclave can run a cycle; failed cycle needs a note; batch code is unique
        Assert.Equal(HttpStatusCode.BadRequest, (await o.PostAsync("/api/operations/sterilization", new { equipmentId = chair.GetProperty("id").GetGuid(), batchCode = "B1", program = "134C", passed = true })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await o.PostAsync("/api/operations/sterilization", new { equipmentId = autoId, batchCode = "B1", program = "134C", passed = false })).StatusCode);
        Assert.Equal(HttpStatusCode.Created, (await o.PostAsync("/api/operations/sterilization", new { equipmentId = autoId, batchCode = "B1", program = "134C", passed = true })).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await o.PostAsync("/api/operations/sterilization", new { equipmentId = autoId, batchCode = "B1", program = "134C", passed = true })).StatusCode);
        Assert.Equal(HttpStatusCode.Created, (await o.PostAsync("/api/operations/sterilization", new { equipmentId = autoId, batchCode = "B2", program = "134C", passed = false, note = "Indicator did not change" })).StatusCode);
        var cycles = await o.ReadAsync<JsonElement>(await o.GetAsync("/api/operations/sterilization"));
        Assert.Equal(2, cycles.GetArrayLength());

        Assert.Equal(HttpStatusCode.NoContent, (await o.PostAsync($"/api/operations/equipment/{autoId}/archive")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await o.PostAsync("/api/operations/sterilization", new { equipmentId = autoId, batchCode = "B3", program = "134C", passed = true })).StatusCode);
    }

    [Fact]
    public async Task Lab_orders_lifecycle_isolation_and_permissions()
    {
        var (a, _) = await Seed.RegisterOwnerAsync(f);
        var (b, _) = await Seed.RegisterOwnerAsync(f);
        var patient = await Seed.CreatePatientAsync(a);
        var due = DateTime.UtcNow.Date.AddDays(5).ToString("yyyy-MM-dd");
        Assert.Equal(HttpStatusCode.BadRequest, (await a.PostAsync("/api/operations/lab-orders", new { patientId = Guid.NewGuid(), labName = "L", workType = "Crown", dueOn = due })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await a.PostAsync("/api/operations/lab-orders", new { patientId = patient, labName = "L", workType = "Crown", tooth = 99, dueOn = due })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await a.PostAsync("/api/operations/lab-orders", new { patientId = patient, labName = "L", workType = "Crown", sentOn = due, dueOn = "2020-01-01" })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await a.PostAsync("/api/operations/lab-orders", new { patientId = patient, labName = "L", workType = "Crown", dueOn = due, cost = 10.005m })).StatusCode);

        var o1 = await a.ReadAsync<JsonElement>(await a.PostAsync("/api/operations/lab-orders", new { patientId = patient, labName = "DentLab", workType = "Zirconia crown", tooth = 36, dueOn = due, cost = 450m }));
        var id = o1.GetProperty("id").GetGuid();
        Assert.Equal("Sent", o1.GetProperty("status").GetString());
        var late = await a.ReadAsync<JsonElement>(await a.PostAsync("/api/operations/lab-orders", new { patientId = patient, labName = "DentLab", workType = "Bridge", sentOn = "2020-01-01", dueOn = "2020-01-10" }));
        Assert.True(late.GetProperty("overdue").GetBoolean());

        Assert.Equal(0, (await b.ReadAsync<JsonElement>(await b.GetAsync("/api/operations/lab-orders"))).GetArrayLength());
        Assert.Equal(HttpStatusCode.NotFound, (await b.PostAsync($"/api/operations/lab-orders/{id}/receive", new { })).StatusCode);

        var done = await a.ReadAsync<JsonElement>(await a.PostAsync($"/api/operations/lab-orders/{id}/receive", new { }));
        Assert.Equal("Received", done.GetProperty("status").GetString());
        Assert.Equal(HttpStatusCode.Conflict, (await a.PostAsync($"/api/operations/lab-orders/{id}/receive", new { })).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await a.PostAsync($"/api/operations/lab-orders/{id}/cancel", new { reason = "x" })).StatusCode);
        var lateId = late.GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.BadRequest, (await a.PostAsync($"/api/operations/lab-orders/{lateId}/cancel", new { reason = "" })).StatusCode);
        Assert.Equal("Cancelled", (await a.ReadAsync<JsonElement>(await a.PostAsync($"/api/operations/lab-orders/{lateId}/cancel", new { reason = "Patient declined" }))).GetProperty("status").GetString());
        Assert.Equal(0, (await a.ReadAsync<JsonElement>(await a.GetAsync("/api/operations/lab-orders?openOnly=true"))).GetArrayLength());

        var (_, dEmail) = await Seed.CreateUserAsync(a, "Dentist");
        var dentist = f.NewClient(); await dentist.LoginAsync(dEmail, Seed.Password);
        Assert.Equal(HttpStatusCode.OK, (await dentist.GetAsync("/api/operations/equipment")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await dentist.PostAsync("/api/operations/equipment", new { name = "X", kind = "Other" })).StatusCode);
    }

    [Fact]
    public async Task Default_dates_follow_the_clinic_time_zone_not_utc()
    {
        // Pick a zone whose calendar date differs from the UTC date right now.
        var zone = TimeZoneInfo.FindSystemTimeZoneById(DateTime.UtcNow.Hour >= 11 ? "Pacific/Kiritimati" : "Etc/GMT+12");
        var tag = Guid.NewGuid().ToString("N")[..8];
        var c = f.NewClient();
        await c.RefreshCsrfAsync();
        Assert.Equal(HttpStatusCode.Created, (await c.PostAsync("/api/setup/organization", new
        {
            organizationName = $"Org {tag}", clinicName = $"Clinic {tag}", adminFullName = "Test Owner",
            adminEmail = $"owner-{tag}@example.test", adminPassword = Seed.Password, timeZoneId = zone.Id,
        })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await c.LoginAsync($"owner-{tag}@example.test", Seed.Password)).StatusCode);
        var patient = await Seed.CreatePatientAsync(c);

        var local = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(DateTimeOffset.UtcNow, zone).DateTime);
        Assert.NotEqual(DateOnly.FromDateTime(DateTime.UtcNow), local);
        var order = await c.ReadAsync<JsonElement>(await c.PostAsync("/api/operations/lab-orders",
            new { patientId = patient, labName = "L", workType = "Crown", dueOn = local.AddDays(5).ToString("yyyy-MM-dd") }));
        Assert.Equal(local.ToString("yyyy-MM-dd"), order.GetProperty("sentOn").GetString());
    }
}
