using System.Net;
using System.Text.Json;

namespace Dentalis.IntegrationTests;

[Collection("api")]
public class TenantIsolationTests(DentalisFactory f)
{
    [Fact]
    public async Task Organization_B_cannot_see_or_touch_organization_A_data()
    {
        var (a, _) = await Seed.RegisterOwnerAsync(f);
        var (b, _) = await Seed.RegisterOwnerAsync(f);
        var (dentistA, _) = await Seed.CreateUserAsync(a, "Dentist");
        var (dentistB, _) = await Seed.CreateUserAsync(b, "Dentist");
        var patientA = await Seed.CreatePatientAsync(a, "Secretov", "Alpha", "+992 91 777 88 99");
        var start = Seed.Slot(2, 6);
        var apptA = await a.ReadAsync<JsonElement>(await a.PostAsync("/api/appointments", new { patientId = patientA, dentistId = dentistA, startsAt = start, durationMinutes = 30 }));

        // direct object reference (IDOR/BOLA)
        Assert.Equal(HttpStatusCode.NotFound, (await b.GetAsync($"/api/patients/{patientA}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await b.PutAsync($"/api/patients/{patientA}", new { lastName = "Hacked", firstName = "X" })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await b.PostAsync($"/api/patients/{patientA}/archive")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await b.PostAsync($"/api/appointments/{apptA.GetProperty("id").GetGuid()}/cancel", new { reason = "x" })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await b.PutAsync($"/api/users/{dentistA}/active", new { isActive = false })).StatusCode);

        // search, lists, audit
        var search = await b.ReadAsync<JsonElement>(await b.GetAsync("/api/patients?q=secretov"));
        Assert.Equal(0, search.GetProperty("total").GetInt32());
        var users = await b.ReadAsync<JsonElement>(await b.GetAsync("/api/users"));
        Assert.DoesNotContain(users.EnumerateArray(), u => u.GetProperty("id").GetGuid() == dentistA);
        var dentists = await b.ReadAsync<JsonElement>(await b.GetAsync("/api/appointments/dentists"));
        Assert.DoesNotContain(dentists.EnumerateArray(), u => u.GetProperty("id").GetGuid() == dentistA);
        var range = $"from={Uri.EscapeDataString(start.AddHours(-1).ToString("O"))}&to={Uri.EscapeDataString(start.AddHours(1).ToString("O"))}";
        Assert.Equal(0, (await b.ReadAsync<JsonElement>(await b.GetAsync($"/api/appointments?{range}"))).GetArrayLength());

        // cross-tenant references on write
        var cross1 = await b.PostAsync("/api/appointments", new { patientId = patientA, dentistId = dentistB, startsAt = start, durationMinutes = 30 });
        Assert.Equal(HttpStatusCode.BadRequest, cross1.StatusCode);
        var patientB = await Seed.CreatePatientAsync(b);
        var cross2 = await b.PostAsync("/api/appointments", new { patientId = patientB, dentistId = dentistA, startsAt = start, durationMinutes = 30 });
        Assert.Equal(HttpStatusCode.BadRequest, cross2.StatusCode);

        // A is untouched
        var still = await a.ReadAsync<JsonElement>(await a.GetAsync($"/api/patients/{patientA}"));
        Assert.Equal("Secretov", still.GetProperty("lastName").GetString());
    }
}

[Collection("api")]
public class SchedulingConcurrencyTests(DentalisFactory f)
{
    [Fact]
    public async Task Overlapping_appointments_are_rejected_but_adjacent_ones_are_allowed()
    {
        var (c, _) = await Seed.RegisterOwnerAsync(f);
        var (dentist, _) = await Seed.CreateUserAsync(c, "Dentist");
        var p1 = await Seed.CreatePatientAsync(c, "One", "A");
        var p2 = await Seed.CreatePatientAsync(c, "Two", "B");
        var t = Seed.Slot(3, 5);

        Assert.Equal(HttpStatusCode.Created, (await c.PostAsync("/api/appointments", new { patientId = p1, dentistId = dentist, startsAt = t, durationMinutes = 30 })).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await c.PostAsync("/api/appointments", new { patientId = p2, dentistId = dentist, startsAt = t.AddMinutes(15), durationMinutes = 30 })).StatusCode);
        Assert.Equal(HttpStatusCode.Created, (await c.PostAsync("/api/appointments", new { patientId = p2, dentistId = dentist, startsAt = t.AddMinutes(30), durationMinutes = 30 })).StatusCode);
        // the same patient cannot be in two places at once either
        var (dentist2, _) = await Seed.CreateUserAsync(c, "Dentist");
        Assert.Equal(HttpStatusCode.Conflict, (await c.PostAsync("/api/appointments", new { patientId = p1, dentistId = dentist2, startsAt = t, durationMinutes = 30 })).StatusCode);
    }

    [Fact]
    public async Task Cancelled_slot_can_be_rebooked()
    {
        var (c, _) = await Seed.RegisterOwnerAsync(f);
        var (dentist, _) = await Seed.CreateUserAsync(c, "Dentist");
        var p = await Seed.CreatePatientAsync(c);
        var t = Seed.Slot(4, 5);
        var first = await c.ReadAsync<JsonElement>(await c.PostAsync("/api/appointments", new { patientId = p, dentistId = dentist, startsAt = t, durationMinutes = 30 }));
        Assert.Equal(HttpStatusCode.NoContent, (await c.PostAsync($"/api/appointments/{first.GetProperty("id").GetGuid()}/cancel", new { reason = "patient asked" })).StatusCode);
        Assert.Equal(HttpStatusCode.Created, (await c.PostAsync("/api/appointments", new { patientId = p, dentistId = dentist, startsAt = t, durationMinutes = 30 })).StatusCode);
    }

    [Fact]
    public async Task Parallel_bookings_of_the_same_slot_produce_exactly_one_winner()
    {
        var (owner, _) = await Seed.RegisterOwnerAsync(f);
        var (dentist, _) = await Seed.CreateUserAsync(owner, "Dentist");
        var patients = new List<Guid>();
        for (var i = 0; i < 8; i++) patients.Add(await Seed.CreatePatientAsync(owner, $"Racer{i}", "X"));
        var t = Seed.Slot(5, 5);

        var results = await Task.WhenAll(patients.Select(p =>
            owner.PostAsync("/api/appointments", new { patientId = p, dentistId = dentist, startsAt = t, durationMinutes = 30 })));
        var summary = string.Join(",", results.Select(r => (int)r.StatusCode)) + " " + string.Join(" | ", await Task.WhenAll(results.Where(r => r.StatusCode != HttpStatusCode.Created && r.StatusCode != HttpStatusCode.Conflict).Select(r => r.Content.ReadAsStringAsync())));
        Assert.True(results.Count(r => r.StatusCode == HttpStatusCode.Created) == 1, summary);
        Assert.True(results.Count(r => r.StatusCode == HttpStatusCode.Conflict) == 7, summary);
    }
}

public class RateLimitTests
{
    [Fact]
    public async Task Login_is_rate_limited_per_client()
    {
        var factory = new DentalisFactory(new() { ["Security__AuthPermitPerMinute"] = "3" });
        await ((IAsyncLifetime)factory).InitializeAsync();
        try
        {
            var c = factory.NewClient();
            await c.RefreshCsrfAsync();
            var codes = new List<HttpStatusCode>();
            for (var i = 0; i < 6; i++) codes.Add((await c.PostAsync("/api/auth/login", new { email = "x@example.test", password = "Wrong-Password-1" })).StatusCode);
            Assert.Contains(HttpStatusCode.TooManyRequests, codes);
            Assert.Equal(HttpStatusCode.Unauthorized, codes[0]);
        }
        finally { await ((IAsyncLifetime)factory).DisposeAsync(); }
    }

    [Fact]
    public async Task Every_api_request_counts_towards_the_general_limit()
    {
        var factory = new DentalisFactory(new() { ["Security__ApiPermitPerMinute"] = "3" });
        await ((IAsyncLifetime)factory).InitializeAsync();
        try
        {
            var c = factory.NewClient();
            var codes = new List<HttpStatusCode>();
            for (var i = 0; i < 5; i++) codes.Add((await c.GetAsync("/api/patients")).StatusCode);
            Assert.Equal(HttpStatusCode.Unauthorized, codes[0]);
            Assert.Equal(HttpStatusCode.TooManyRequests, codes[^1]);
        }
        finally { await ((IAsyncLifetime)factory).DisposeAsync(); }
    }
}
