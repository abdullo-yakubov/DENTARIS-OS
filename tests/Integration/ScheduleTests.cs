using System.Net;
using System.Text.Json;

namespace Dentalis.IntegrationTests;

[Collection("api")]
public class ScheduleTests(DentalisFactory f)
{
    // Default organization: Asia/Dushanbe (UTC+5), 09:00-18:00, so 04:00-13:00 UTC.
    private static string Day(DateTimeOffset slot) => slot.UtcDateTime.ToString("yyyy-MM-dd");
    private static string Iso(DateTimeOffset slot) => slot.UtcDateTime.ToString("yyyy-MM-ddTHH:mm:ssZ");

    private async Task<ApiClient> LoginAsync(ApiClient owner, string role)
    {
        var (_, email) = await Seed.CreateUserAsync(owner, role);
        var c = f.NewClient();
        Assert.Equal(HttpStatusCode.OK, (await c.LoginAsync(email, Seed.Password)).StatusCode);
        return c;
    }

    private static async Task<Guid> BookAsync(ApiClient c, Guid patient, Guid dentist, DateTimeOffset at) =>
        (await c.ReadAsync<JsonElement>(await c.PostAsync("/api/appointments",
            new { patientId = patient, dentistId = dentist, startsAt = at, durationMinutes = 60 }))).GetProperty("id").GetGuid();

    private static object Move(DateTimeOffset at, Guid dentist) => new { startsAt = at, durationMinutes = 60, dentistId = dentist, chairId = (Guid?)null };

    [Fact]
    public async Task Day_reports_utilisation_waits_and_statuses()
    {
        var (owner, _) = await Seed.RegisterOwnerAsync(f);
        var (dentist, _) = await Seed.CreateUserAsync(owner, "Dentist");
        var p1 = await Seed.CreatePatientAsync(owner);
        var p2 = await Seed.CreatePatientAsync(owner);
        var at = Seed.Slot(5, 5);
        var first = await BookAsync(owner, p1, dentist, at);
        var second = await BookAsync(owner, p2, dentist, at.AddHours(2));
        Assert.Equal(HttpStatusCode.NoContent, (await owner.PostAsync($"/api/appointments/{second}/cancel", new { reason = "Ill" })).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await owner.PostAsync($"/api/appointments/{first}/status", new { status = "Arrived" })).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await owner.PostAsync($"/api/appointments/{first}/status", new { status = "InProgress" })).StatusCode);

        var day = await owner.ReadAsync<JsonElement>(await owner.GetAsync($"/api/schedule/day?date={Day(at)}"));
        var summary = day.GetProperty("summary");
        Assert.Equal(1080, summary.GetProperty("capacityMinutes").GetInt32()); // owner + dentist, 9 h each
        Assert.Equal(60, summary.GetProperty("bookedMinutes").GetInt32());
        Assert.Equal(6, summary.GetProperty("utilizationPercent").GetInt32());
        Assert.Equal(2, summary.GetProperty("total").GetInt32());
        Assert.Equal(1, summary.GetProperty("cancelled").GetInt32());
        Assert.Equal(1, summary.GetProperty("inProgress").GetInt32());
        Assert.Equal(1, summary.GetProperty("waitSamples").GetInt32());
        var visit = day.GetProperty("visits")[0];
        Assert.Equal(first, visit.GetProperty("id").GetGuid());
        Assert.NotEqual(JsonValueKind.Null, visit.GetProperty("arrivedAt").ValueKind);
        Assert.Equal(0, visit.GetProperty("waitMinutes").GetInt32());
        Assert.Equal(JsonValueKind.Null, day.GetProperty("visits")[1].GetProperty("waitMinutes").ValueKind);
    }

    [Fact]
    public async Task Reschedule_moves_a_visit_and_refuses_overlap_and_started_visits()
    {
        var (owner, _) = await Seed.RegisterOwnerAsync(f);
        var (dentist, _) = await Seed.CreateUserAsync(owner, "Dentist");
        var at = Seed.Slot(6, 5);
        var first = await BookAsync(owner, await Seed.CreatePatientAsync(owner), dentist, at);
        var second = await BookAsync(owner, await Seed.CreatePatientAsync(owner), dentist, at.AddHours(2));
        await owner.PostAsync($"/api/appointments/{second}/status", new { status = "Confirmed" });

        Assert.Equal(HttpStatusCode.Conflict, (await owner.PutAsync($"/api/appointments/{second}/schedule", Move(at.AddMinutes(30), dentist))).StatusCode);
        var moved = await owner.ReadAsync<JsonElement>(await owner.PutAsync($"/api/appointments/{second}/schedule", Move(at.AddHours(3), dentist)));
        Assert.Equal("Scheduled", moved.GetProperty("status").GetString());
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PutAsync($"/api/appointments/{second}/schedule", Move(at.AddHours(3), Guid.NewGuid()))).StatusCode);

        await owner.PostAsync($"/api/appointments/{first}/status", new { status = "Arrived" });
        Assert.Equal(HttpStatusCode.Conflict, (await owner.PutAsync($"/api/appointments/{first}/schedule", Move(at.AddHours(5), dentist))).StatusCode);
    }

    [Fact]
    public async Task Schedule_enforces_permissions_and_tenant_isolation()
    {
        var (a, _) = await Seed.RegisterOwnerAsync(f);
        var (b, _) = await Seed.RegisterOwnerAsync(f);
        var (dentist, _) = await Seed.CreateUserAsync(a, "Dentist");
        var at = Seed.Slot(7, 5);
        var id = await BookAsync(a, await Seed.CreatePatientAsync(a), dentist, at);

        Assert.Equal(HttpStatusCode.Unauthorized, (await f.NewClient().GetAsync($"/api/schedule/day?date={Day(at)}")).StatusCode);
        var manager = await LoginAsync(a, "Manager");
        Assert.Equal(HttpStatusCode.OK, (await manager.GetAsync($"/api/schedule/day?date={Day(at)}")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await manager.PutAsync($"/api/appointments/{id}/schedule", Move(at.AddHours(1), dentist))).StatusCode);

        var other = await b.ReadAsync<JsonElement>(await b.GetAsync($"/api/schedule/day?date={Day(at)}"));
        Assert.Equal(0, other.GetProperty("visits").GetArrayLength());
        Assert.Equal(HttpStatusCode.NotFound, (await b.PutAsync($"/api/appointments/{id}/schedule", Move(at.AddHours(1), dentist))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await b.GetAsync($"/api/schedule/slots?dentistId={dentist}")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await b.GetAsync($"/api/schedule/candidates?dentistId={dentist}&startsAt={Iso(at)}&durationMinutes=30")).StatusCode);
    }

    [Fact]
    public async Task Slots_skip_booked_time()
    {
        var (owner, _) = await Seed.RegisterOwnerAsync(f);
        var (dentist, _) = await Seed.CreateUserAsync(owner, "Dentist");
        var at = Seed.Slot(8, 5);
        await BookAsync(owner, await Seed.CreatePatientAsync(owner), dentist, at);

        var slots = await owner.ReadAsync<JsonElement>(await owner.GetAsync(
            $"/api/schedule/slots?durationMinutes=30&from={Day(at)}&days=1&dentistId={dentist}&limit=50"));
        Assert.True(slots.GetArrayLength() > 0);
        Assert.All(slots.EnumerateArray(), s => Assert.False(
            s.GetProperty("startsAt").GetDateTimeOffset() < at.AddHours(1) && s.GetProperty("endsAt").GetDateTimeOffset() > at));
        Assert.Contains("adjacent", slots[0].GetProperty("reasons").EnumerateArray().Select(r => r.GetString()));
    }

    [Fact]
    public async Task Treatment_plan_candidates_are_hidden_without_clinical_access()
    {
        var (owner, _) = await Seed.RegisterOwnerAsync(f);
        var (dentist, _) = await Seed.CreateUserAsync(owner, "Dentist");
        var planned = await Seed.CreatePatientAsync(owner);
        var queued = await Seed.CreatePatientAsync(owner);
        var url = $"/api/patients/{planned}/plans";
        var plan = (await owner.ReadAsync<JsonElement>(await owner.PostAsync(url, new { title = "Crown" }))).GetProperty("id").GetGuid();
        await owner.PostAsync($"{url}/{plan}/items", new { description = "Crown", price = 100m });
        await owner.PostAsync($"{url}/{plan}/propose");
        await owner.ReadAsync<JsonElement>(await owner.PostAsync($"{url}/{plan}/accept", new { consentGivenBy = "Patient" }));
        await owner.ReadAsync<JsonElement>(await owner.PostAsync("/api/waitlist", new { patientId = queued }));
        var query = $"/api/schedule/candidates?dentistId={dentist}&startsAt={Iso(Seed.Slot(9, 5))}&durationMinutes=30";

        var full = await owner.ReadAsync<JsonElement>(await owner.GetAsync(query));
        Assert.Equal(["waitlist", "plan"], full.EnumerateArray().Select(r => r.GetProperty("source").GetString()));

        foreach (var role in new[] { "Receptionist", "Administrator" })
        {
            var client = await LoginAsync(owner, role);
            var rows = await client.ReadAsync<JsonElement>(await client.GetAsync(query));
            Assert.Equal(["waitlist"], rows.EnumerateArray().Select(r => r.GetProperty("source").GetString()));
        }
    }
}
