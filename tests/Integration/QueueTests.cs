using System.Net;
using System.Text.Json;

namespace Tabassum.IntegrationTests;

[Collection("api")]
public class QueueTests(TabassumFactory f)
{
    private sealed record Visit(Guid PatientId, Guid AppointmentId);

    /// <summary>A time on today's clinic date (Asia/Dushanbe). Past times of today are accepted by the schedule.</summary>
    private static DateTimeOffset Today(int hour)
    {
        var offset = TimeSpan.FromHours(5);
        return new DateTimeOffset(DateTimeOffset.UtcNow.ToOffset(offset).Date.AddHours(hour), offset).ToUniversalTime();
    }

    private async Task<(ApiClient Owner, Guid DentistId)> SetupAsync()
    {
        var (owner, _) = await Seed.RegisterOwnerAsync(f);
        var dentist = await Seed.CreateUserAsync(owner, "Dentist");
        return (owner, dentist.Id);
    }

    private static async Task<Visit> VisitAsync(ApiClient c, Guid dentistId, int hour, string last = "Rahimov", string first = "Farrukh")
    {
        var patient = await Seed.CreatePatientAsync(c, last, first);
        var created = await c.ReadAsync<JsonElement>(await c.PostAsync("/api/appointments",
            new { patientId = patient, dentistId, startsAt = Today(hour), durationMinutes = 30, reason = "Toothache-secret" }));
        return new Visit(patient, created.GetProperty("id").GetGuid());
    }

    private static async Task<List<JsonElement>> TicketsAsync(ApiClient c, HttpResponseMessage response) =>
        (await c.ReadAsync<JsonElement>(response)).GetProperty("tickets").EnumerateArray().ToList();

    private static async Task<JsonElement> CheckInAsync(ApiClient c, Visit v) =>
        (await TicketsAsync(c, await c.PostAsync("/api/queue/check-in", new { appointmentId = v.AppointmentId })))
            .Single(t => t.GetProperty("appointmentId").GetGuid() == v.AppointmentId);

    private static async Task<string> IssueTokenAsync(ApiClient owner) =>
        (await owner.ReadAsync<JsonElement>(await owner.PostAsync("/api/queue/board/token"))).GetProperty("token").GetString()!;

    [Fact]
    public async Task Concurrent_check_in_issues_one_ticket()
    {
        var (owner, dentist) = await SetupAsync();
        var visit = await VisitAsync(owner, dentist, 9);
        await owner.RefreshCsrfAsync();

        var responses = await Task.WhenAll(
            owner.PostAsync("/api/queue/check-in", new { appointmentId = visit.AppointmentId }),
            owner.PostAsync("/api/queue/check-in", new { appointmentId = visit.AppointmentId }));

        Assert.All(responses, r => Assert.Equal(HttpStatusCode.OK, r.StatusCode));
        var ticket = Assert.Single(await TicketsAsync(owner, await owner.PostAsync("/api/queue/sync")));
        Assert.Equal("A-01", ticket.GetProperty("code").GetString());
    }

    [Fact]
    public async Task Public_board_shows_codes_only_and_the_link_can_be_replaced_and_revoked()
    {
        var (owner, dentist) = await SetupAsync();
        var visit = await VisitAsync(owner, dentist, 9, "Zzsecretlast", "Zzsecretfirst");
        var ticket = await CheckInAsync(owner, visit);
        var ticketId = ticket.GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.NoContent, (await owner.PostAsync($"/api/queue/tickets/{ticketId}/call", new { })).StatusCode);

        var token = await IssueTokenAsync(owner);
        var anonymous = f.NewClient();
        var response = await anonymous.GetAsync($"/api/public/board/{token}");
        var raw = await response.Content.ReadAsStringAsync();
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Contains("A-01", raw);
        Assert.Contains("Called", raw);
        foreach (var secret in new[]
                 {
                     "Zzsecretlast", "Zzsecretfirst", "Toothache-secret", "Dentist ", visit.PatientId.ToString(),
                     visit.AppointmentId.ToString(), ticketId.ToString(), dentist.ToString(),
                 })
            Assert.DoesNotContain(secret, raw, StringComparison.OrdinalIgnoreCase);

        var replaced = await IssueTokenAsync(owner);
        Assert.Equal(HttpStatusCode.NotFound, (await anonymous.GetAsync($"/api/public/board/{token}")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await anonymous.GetAsync($"/api/public/board/{replaced}")).StatusCode);

        Assert.True((await owner.SendAsync(HttpMethod.Delete, "/api/queue/board/token")).IsSuccessStatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await anonymous.GetAsync($"/api/public/board/{replaced}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await anonymous.GetAsync($"/api/public/board/{new string('a', 43)}")).StatusCode);
    }

    [Fact]
    public async Task Queue_is_isolated_between_organizations()
    {
        var (a, dentist) = await SetupAsync();
        var (b, _) = await SetupAsync();
        var visit = await VisitAsync(a, dentist, 9);
        var ticketId = (await CheckInAsync(a, visit)).GetProperty("id").GetGuid();
        var token = await IssueTokenAsync(a);

        Assert.Empty(await TicketsAsync(b, await b.PostAsync("/api/queue/sync")));
        Assert.Equal(HttpStatusCode.NotFound, (await b.PostAsync($"/api/queue/tickets/{ticketId}/call", new { })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await b.PostAsync("/api/queue/check-in", new { appointmentId = visit.AppointmentId })).StatusCode);
        var settings = await b.ReadAsync<JsonElement>(await b.GetAsync("/api/queue/board"));
        Assert.False(settings.GetProperty("hasLink").GetBoolean());

        Assert.True((await b.SendAsync(HttpMethod.Delete, "/api/queue/board/token")).IsSuccessStatusCode);
        Assert.Equal(HttpStatusCode.OK, (await f.NewClient().GetAsync($"/api/public/board/{token}")).StatusCode);
    }

    [Fact]
    public async Task Queue_permissions_are_enforced()
    {
        var (owner, _) = await SetupAsync();
        var manager = await Seed.CreateUserAsync(owner, "Manager");
        var receptionist = await Seed.CreateUserAsync(owner, "Receptionist");
        var reader = f.NewClient();
        await reader.LoginAsync(manager.Email, Seed.Password);
        var desk = f.NewClient();
        await desk.LoginAsync(receptionist.Email, Seed.Password);

        Assert.Equal(HttpStatusCode.Unauthorized, (await f.NewClient().GetAsync("/api/queue")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await reader.GetAsync("/api/queue")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await reader.PostAsync("/api/queue/sync")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await desk.PostAsync("/api/queue/sync")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await desk.GetAsync("/api/queue/board")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await desk.PostAsync("/api/queue/board/token")).StatusCode);
    }
}
