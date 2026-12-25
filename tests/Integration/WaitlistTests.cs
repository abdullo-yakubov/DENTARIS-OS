using System.Net;
using System.Text.Json;

namespace Tabassum.IntegrationTests;

[Collection("api")]
public class WaitlistTests(TabassumFactory f)
{
    [Fact]
    public async Task Waitlist_add_book_and_remove_flow()
    {
        var (owner, _) = await Seed.RegisterOwnerAsync(f);
        var (dentist, _) = await Seed.CreateUserAsync(owner, "Dentist");
        var p1 = await Seed.CreatePatientAsync(owner);
        var p2 = await Seed.CreatePatientAsync(owner);

        var e1 = await owner.ReadAsync<JsonElement>(await owner.PostAsync("/api/waitlist", new { patientId = p1, dentistId = dentist, note = "Morning only" }));
        var id1 = e1.GetProperty("id").GetGuid();
        Assert.Equal("Waiting", e1.GetProperty("status").GetString());
        Assert.Equal(HttpStatusCode.Conflict, (await owner.PostAsync("/api/waitlist", new { patientId = p1 })).StatusCode); // already waiting
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PostAsync("/api/waitlist", new { patientId = Guid.NewGuid() })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PostAsync("/api/waitlist", new { patientId = p2, preferredFrom = "2027-02-10", preferredTo = "2027-02-01" })).StatusCode);

        var booked = await owner.PostAsync($"/api/waitlist/{id1}/book", new { dentistId = dentist, startsAt = Seed.Slot(4, 6), durationMinutes = 30 });
        Assert.Equal(HttpStatusCode.OK, booked.StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await owner.PostAsync($"/api/waitlist/{id1}/book", new { dentistId = dentist, startsAt = Seed.Slot(4, 8), durationMinutes = 30 })).StatusCode);
        var waiting = await owner.ReadAsync<JsonElement>(await owner.GetAsync("/api/waitlist"));
        Assert.Equal(0, waiting.GetArrayLength());
        var done = await owner.ReadAsync<JsonElement>(await owner.GetAsync("/api/waitlist?status=Booked"));
        Assert.Equal(1, done.GetArrayLength());

        // the patient can be queued again once the previous entry is closed
        var e2 = await owner.ReadAsync<JsonElement>(await owner.PostAsync("/api/waitlist", new { patientId = p1 }));
        var id2 = e2.GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PostAsync($"/api/waitlist/{id2}/remove", new { reason = "" })).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await owner.PostAsync($"/api/waitlist/{id2}/remove", new { reason = "Patient found another clinic" })).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await owner.PostAsync($"/api/waitlist/{id2}/remove", new { reason = "again" })).StatusCode);
    }

    [Fact]
    public async Task Waitlist_is_tenant_isolated_and_reminders_list_upcoming_appointments()
    {
        var (a, _) = await Seed.RegisterOwnerAsync(f);
        var (b, _) = await Seed.RegisterOwnerAsync(f);
        var pa = await Seed.CreatePatientAsync(a);
        var entry = await a.ReadAsync<JsonElement>(await a.PostAsync("/api/waitlist", new { patientId = pa }));
        var id = entry.GetProperty("id").GetGuid();
        Assert.Equal(0, (await b.ReadAsync<JsonElement>(await b.GetAsync("/api/waitlist"))).GetArrayLength());
        Assert.Equal(HttpStatusCode.NotFound, (await b.PostAsync($"/api/waitlist/{id}/remove", new { reason = "x" })).StatusCode);

        var (rec, email) = await Seed.CreateUserAsync(a, "Receptionist");
        var rc = f.NewClient();
        await rc.LoginAsync(email, Seed.Password);
        Assert.Equal(HttpStatusCode.OK, (await rc.GetAsync("/api/waitlist")).StatusCode);

        var (dentist, _) = await Seed.CreateUserAsync(a, "Dentist");
        var soon = DateTimeOffset.UtcNow.AddHours(5);
        Assert.Equal(HttpStatusCode.Created, (await a.PostAsync("/api/appointments", new { patientId = pa, dentistId = dentist, startsAt = soon, durationMinutes = 30 })).StatusCode);
        var rem = await a.ReadAsync<JsonElement>(await a.GetAsync("/api/reminders?hours=24"));
        Assert.Equal(1, rem.GetArrayLength());
        Assert.Equal(0, (await b.ReadAsync<JsonElement>(await b.GetAsync("/api/reminders?hours=24"))).GetArrayLength());
        Assert.Equal(HttpStatusCode.BadRequest, (await a.GetAsync("/api/reminders?hours=0")).StatusCode);
    }
}
