using System.Net;
using System.Text.Json;

namespace Tabassum.IntegrationTests;

[Collection("api")]
public class ProfileTests(TabassumFactory f)
{
    private static object Body(string fullName = "New Name", string? phone = "+992 (90) 123-45-67", string? color = "violet",
        string? language = "tg", string? workingSince = "2015-03-01", string? bio = "About me") =>
        new { fullName, jobTitle = "Senior dentist", specialization = "Endodontics", phone, bio, color, language, workingSince };

    private static Dictionary<string, int> Stats(JsonElement profile) =>
        profile.GetProperty("stats").EnumerateArray().ToDictionary(s => s.GetProperty("key").GetString()!, s => s.GetProperty("value").GetInt32());

    private async Task<ApiClient> SignInAsync(string email)
    {
        var c = f.NewClient();
        Assert.Equal(HttpStatusCode.OK, (await c.LoginAsync(email, Seed.Password)).StatusCode);
        return c;
    }

    [Fact]
    public async Task User_reads_and_updates_only_allowed_fields_of_own_profile()
    {
        var (owner, _) = await Seed.RegisterOwnerAsync(f);
        var (id, email) = await Seed.CreateUserAsync(owner, "Dentist");
        var dentist = await SignInAsync(email);

        var before = await dentist.ReadAsync<JsonElement>(await dentist.GetAsync("/api/profile"));
        Assert.Equal(id, before.GetProperty("id").GetGuid());
        Assert.Equal(JsonValueKind.Null, before.GetProperty("jobTitle").ValueKind);
        Assert.False(before.GetProperty("mfaEnabled").GetBoolean());

        // roles, email and permissions in the body are ignored
        var after = await dentist.ReadAsync<JsonElement>(await dentist.PutAsync("/api/profile", new
        {
            fullName = "  New Name  ", jobTitle = "Senior dentist", specialization = "Endodontics", phone = "+992 900 00 00 00",
            bio = "", color = "violet", language = "tg", workingSince = "2015-03-01",
            email = "intruder@example.test", roles = new[] { "Owner" }, permissions = new[] { "users.manage" },
        }));
        Assert.Equal("New Name", after.GetProperty("fullName").GetString());
        Assert.Equal("Endodontics", after.GetProperty("specialization").GetString());
        Assert.Equal("2015-03-01", after.GetProperty("workingSince").GetString());
        Assert.Equal(JsonValueKind.Null, after.GetProperty("bio").ValueKind);
        Assert.Equal(email, after.GetProperty("email").GetString());
        Assert.Equal("Dentist", Assert.Single(after.GetProperty("roles").EnumerateArray()).GetString());
        Assert.DoesNotContain(after.GetProperty("permissions").EnumerateArray(), p => p.GetString() == "users.manage");
        Assert.Equal(HttpStatusCode.Forbidden, (await dentist.GetAsync("/api/users")).StatusCode);

        var audit = await owner.ReadAsync<JsonElement>(await owner.GetAsync("/api/audit"));
        Assert.Contains(audit.EnumerateArray(), a => a.GetProperty("action").GetString() == "profile.updated" && a.GetProperty("userId").GetGuid() == id);
    }

    [Fact]
    public async Task Invalid_values_are_rejected()
    {
        var (owner, _) = await Seed.RegisterOwnerAsync(f);
        var tomorrow = DateTime.UtcNow.AddDays(3).ToString("yyyy-MM-dd");
        object[] invalid =
        [
            Body(fullName: " "), Body(fullName: new string('a', 201)), Body(bio: new string('a', 1001)), Body(phone: "call me"),
            Body(phone: "()"), Body(color: "#ff0000"), Body(language: "de"), Body(workingSince: tomorrow),
        ];
        foreach (var body in invalid)
            Assert.Equal(HttpStatusCode.BadRequest, (await owner.PutAsync("/api/profile", body)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await owner.PutAsync("/api/profile", Body())).StatusCode);
    }

    [Fact]
    public async Task Another_profile_needs_permission_and_stays_inside_the_organization()
    {
        var (a, _) = await Seed.RegisterOwnerAsync(f);
        var (b, _) = await Seed.RegisterOwnerAsync(f);
        var (dentistId, _) = await Seed.CreateUserAsync(a, "Dentist");
        var (_, receptionistEmail) = await Seed.CreateUserAsync(a, "Receptionist");

        var seen = await a.ReadAsync<JsonElement>(await a.GetAsync($"/api/profile/{dentistId}"));
        Assert.False(seen.TryGetProperty("permissions", out _));
        Assert.Equal(HttpStatusCode.NotFound, (await b.GetAsync($"/api/profile/{dentistId}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await a.GetAsync($"/api/profile/{Guid.NewGuid()}")).StatusCode);

        var receptionist = await SignInAsync(receptionistEmail);
        Assert.Equal(HttpStatusCode.Forbidden, (await receptionist.GetAsync($"/api/profile/{dentistId}")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await f.NewClient().GetAsync("/api/profile")).StatusCode);
    }

    [Fact]
    public async Task Stats_are_real_counts_of_the_own_organization()
    {
        var (a, _) = await Seed.RegisterOwnerAsync(f);
        var (b, _) = await Seed.RegisterOwnerAsync(f);
        var (dentistId, _) = await Seed.CreateUserAsync(a, "Dentist");
        var patient = await Seed.CreatePatientAsync(a);
        var created = await a.PostAsync("/api/appointments", new { patientId = patient, dentistId, startsAt = DateTimeOffset.UtcNow, durationMinutes = 30 });
        var visit = (await a.ReadAsync<JsonElement>(created)).GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.NoContent, (await a.PostAsync($"/api/appointments/{visit}/status", new { status = "Completed" })).StatusCode);

        var dentist = Stats(await a.ReadAsync<JsonElement>(await a.GetAsync($"/api/profile/{dentistId}")));
        Assert.Equal(1, dentist["visitsToday"]);
        Assert.Equal(1, dentist["completedMonth"]);
        Assert.Equal(1, dentist["patientsSeen"]);

        var mine = Stats(await a.ReadAsync<JsonElement>(await a.GetAsync("/api/profile")));
        Assert.Equal(1, mine["clinicVisitsToday"]);
        Assert.Equal(2, mine["activeStaff"]);
        var other = Stats(await b.ReadAsync<JsonElement>(await b.GetAsync("/api/profile")));
        Assert.Equal(0, other["clinicVisitsToday"]);
        Assert.Equal(1, other["activeStaff"]);
    }
}
