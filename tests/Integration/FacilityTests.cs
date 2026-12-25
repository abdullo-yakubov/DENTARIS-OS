using System.Net;
using System.Text.Json;

namespace Tabassum.IntegrationTests;

[Collection("api")]
public class FacilityTests(TabassumFactory f)
{
    private static async Task<Guid> ChairAsync(ApiClient owner, string name = "Chair 1")
    {
        var branches = await owner.ReadAsync<JsonElement>(await owner.GetAsync("/api/clinic/branches"));
        var clinicId = branches[0].GetProperty("id").GetGuid();
        var withRoom = await owner.ReadAsync<JsonElement>(await owner.PostAsync($"/api/clinic/branches/{clinicId}/rooms", new { name = "Room A" }));
        var roomId = withRoom[0].GetProperty("rooms")[0].GetProperty("id").GetGuid();
        var withChair = await owner.ReadAsync<JsonElement>(await owner.PostAsync($"/api/clinic/rooms/{roomId}/chairs", new { name }));
        return withChair[0].GetProperty("rooms")[0].GetProperty("chairs")[0].GetProperty("id").GetGuid();
    }

    [Fact]
    public async Task Branch_room_chair_lifecycle_and_double_booking_of_chair_is_rejected()
    {
        var (owner, _) = await Seed.RegisterOwnerAsync(f);
        var branch = await owner.ReadAsync<JsonElement>(await owner.PostAsync("/api/clinic/branches", new { name = "Branch 2", address = "Rudaki 1" }));
        Assert.Equal(2, branch.GetArrayLength());
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PostAsync("/api/clinic/branches", new { name = "" })).StatusCode);

        var chair = await ChairAsync(owner);
        var (d1, _) = await Seed.CreateUserAsync(owner, "Dentist");
        var (d2, _) = await Seed.CreateUserAsync(owner, "Dentist");
        var p1 = await Seed.CreatePatientAsync(owner);
        var p2 = await Seed.CreatePatientAsync(owner);
        var start = Seed.Slot(2, 5);

        Assert.Equal(HttpStatusCode.Created, (await owner.PostAsync("/api/appointments", new { patientId = p1, dentistId = d1, startsAt = start, durationMinutes = 30, chairId = chair })).StatusCode);
        // different dentist and patient, same chair, overlapping time -> exclusion constraint
        Assert.Equal(HttpStatusCode.Conflict, (await owner.PostAsync("/api/appointments", new { patientId = p2, dentistId = d2, startsAt = start.AddMinutes(10), durationMinutes = 30, chairId = chair })).StatusCode);
        // no chair reserved -> allowed
        Assert.Equal(HttpStatusCode.Created, (await owner.PostAsync("/api/appointments", new { patientId = p2, dentistId = d2, startsAt = start.AddMinutes(10), durationMinutes = 30 })).StatusCode);
        // unknown chair
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PostAsync("/api/appointments", new { patientId = p2, dentistId = d2, startsAt = start.AddHours(3), durationMinutes = 30, chairId = Guid.NewGuid() })).StatusCode);

        // archived chair cannot be reserved
        Assert.Equal(HttpStatusCode.OK, (await owner.PostAsync($"/api/clinic/chairs/{chair}/archive")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PostAsync("/api/appointments", new { patientId = p2, dentistId = d2, startsAt = start.AddHours(4), durationMinutes = 30, chairId = chair })).StatusCode);
    }

    [Fact]
    public async Task Facilities_are_tenant_isolated_and_require_permission()
    {
        var (a, _) = await Seed.RegisterOwnerAsync(f);
        var (b, _) = await Seed.RegisterOwnerAsync(f);
        var chairA = await ChairAsync(a);

        var listB = await b.ReadAsync<JsonElement>(await b.GetAsync("/api/clinic/branches"));
        Assert.Equal(1, listB.GetArrayLength());
        Assert.Equal(0, listB[0].GetProperty("rooms").GetArrayLength());
        Assert.Equal(HttpStatusCode.NotFound, (await b.PostAsync($"/api/clinic/chairs/{chairA}/archive")).StatusCode);

        var (dentist, email) = await Seed.CreateUserAsync(a, "Dentist");
        var dc = f.NewClient();
        await dc.LoginAsync(email, Seed.Password);
        Assert.Equal(HttpStatusCode.Forbidden, (await dc.PostAsync("/api/clinic/branches", new { name = "X" })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await dc.GetAsync("/api/clinic/branches")).StatusCode);

        // another tenant's chair cannot be booked
        var (dB, _) = await Seed.CreateUserAsync(b, "Dentist");
        var pB = await Seed.CreatePatientAsync(b);
        Assert.Equal(HttpStatusCode.BadRequest, (await b.PostAsync("/api/appointments", new { patientId = pB, dentistId = dB, startsAt = Seed.Slot(3, 5), durationMinutes = 30, chairId = chairA })).StatusCode);
    }
}
