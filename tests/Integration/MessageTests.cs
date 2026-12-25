using System.Net;
using System.Text.Json;

namespace Dentalis.IntegrationTests;

/// <summary>Synthetic data only; no channel is connected, so nothing is ever sent.</summary>
[Collection("api")]
public class MessageTests(DentalisFactory f)
{
    private const string Phone = "+992 00 000 00 01";

    private async Task<ApiClient> OwnerAsync()
    {
        var (owner, _) = await Seed.RegisterOwnerAsync(f);
        // equal values switch quiet hours off, so the result does not depend on when the test runs
        await owner.ReadAsync<JsonElement>(await owner.PutAsync("/api/messages/settings", new { quietStart = "00:00:00", quietEnd = "00:00:00" }));
        return owner;
    }

    private async Task<ApiClient> UserAsync(ApiClient owner, string role)
    {
        var user = await Seed.CreateUserAsync(owner, role);
        var client = f.NewClient();
        await client.LoginAsync(user.Email, Seed.Password);
        return client;
    }

    private static async Task ConsentAsync(ApiClient c, Guid patient, bool granted = true) =>
        await c.ReadAsync<JsonElement>(await c.PostAsync($"/api/messages/consents/{patient}", new { channel = "WhatsApp", granted, source = "Verbal" }));

    private static async Task<JsonElement> PrepareAsync(ApiClient c, Guid patient, string kind = "FollowUp", decimal? amount = null) =>
        await c.ReadAsync<JsonElement>(await c.PostAsync("/api/messages", new { patientId = patient, kind, amount }));

    private static async Task<List<JsonElement>> ListAsync(ApiClient c) =>
        (await c.ReadAsync<JsonElement>(await c.GetAsync("/api/messages"))).EnumerateArray().ToList();

    [Fact]
    public async Task Nothing_is_prepared_without_consent_and_withdrawal_blocks_sending()
    {
        var owner = await OwnerAsync();
        var patient = await Seed.CreatePatientAsync(owner, phone: Phone);

        Assert.Equal("NoConsent", (await PrepareAsync(owner, patient)).GetProperty("outcome").GetString());
        Assert.Empty(await ListAsync(owner));

        await ConsentAsync(owner, patient);
        var prepared = await PrepareAsync(owner, patient);
        Assert.Equal("Prepared", prepared.GetProperty("outcome").GetString());
        Assert.Equal("AlreadyPrepared", (await PrepareAsync(owner, patient)).GetProperty("outcome").GetString());

        await ConsentAsync(owner, patient, granted: false);
        var id = prepared.GetProperty("messageId").GetGuid();
        var refused = await owner.PostAsync($"/api/messages/{id}/status", new { status = "Sent" });
        Assert.Equal(HttpStatusCode.Conflict, refused.StatusCode);
        Assert.Contains("messages.noConsent", await refused.Content.ReadAsStringAsync());
        Assert.Equal(HttpStatusCode.NoContent, (await owner.PostAsync($"/api/messages/{id}/status", new { status = "Cancelled" })).StatusCode);

        var consent = await owner.ReadAsync<JsonElement>(await owner.GetAsync($"/api/messages/consents/{patient}"));
        Assert.Equal(2, consent.GetProperty("history").GetArrayLength());
    }

    [Fact]
    public async Task Tomorrows_reminders_are_prepared_once()
    {
        var owner = await OwnerAsync();
        var dentist = await Seed.CreateUserAsync(owner, "Dentist");
        var consented = await Seed.CreatePatientAsync(owner, "Testov", "Consented", Phone);
        var silent = await Seed.CreatePatientAsync(owner, "Testov", "Silent", "+992 00 000 00 02");
        await ConsentAsync(owner, consented);
        var offset = TimeSpan.FromHours(5);
        var tomorrow = DateTimeOffset.UtcNow.ToOffset(offset).Date.AddDays(1);
        foreach (var (patient, hour) in new[] { (consented, 9), (silent, 11) })
            await owner.ReadAsync<JsonElement>(await owner.PostAsync("/api/appointments", new
            {
                patientId = patient, dentistId = dentist.Id, startsAt = new DateTimeOffset(tomorrow.AddHours(hour), offset).ToUniversalTime(), durationMinutes = 30,
            }));

        var first = await owner.ReadAsync<JsonElement>(await owner.PostAsync("/api/messages/reminders/prepare"));
        var second = await owner.ReadAsync<JsonElement>(await owner.PostAsync("/api/messages/reminders/prepare"));

        Assert.Equal(1, first.GetProperty("prepared").GetInt32());
        Assert.Equal(1, first.GetProperty("noConsent").GetInt32());
        Assert.Equal(0, second.GetProperty("prepared").GetInt32());
        Assert.Equal(1, second.GetProperty("alreadyPrepared").GetInt32());
        Assert.Contains("09:00", Assert.Single(await ListAsync(owner)).GetProperty("body").GetString());
    }

    [Fact]
    public async Task Debt_messages_and_management_follow_permissions()
    {
        var owner = await OwnerAsync();
        var patient = await Seed.CreatePatientAsync(owner, phone: Phone);
        await ConsentAsync(owner, patient);
        var debt = (await PrepareAsync(owner, patient, "Debt", 150m)).GetProperty("messageId").GetGuid();
        var dentist = await UserAsync(owner, "Dentist");
        var manager = await UserAsync(owner, "Manager");

        Assert.Empty(await ListAsync(dentist));
        Assert.Equal(HttpStatusCode.NotFound, (await dentist.PostAsync($"/api/messages/{debt}/status", new { status = "Sent" })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await dentist.PostAsync("/api/messages", new { patientId = patient, kind = "Debt", amount = 1m })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await dentist.PutAsync("/api/messages/settings", new { quietStart = "21:00:00", quietEnd = "09:00:00" })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await dentist.PutAsync("/api/messages/templates/Reminder/ru", new { body = "x" })).StatusCode);
        Assert.Single(await ListAsync(manager));
        Assert.Equal(HttpStatusCode.Forbidden, (await manager.PostAsync("/api/messages/reminders/prepare")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden,
            (await manager.PostAsync($"/api/messages/consents/{patient}", new { channel = "Sms", granted = true, source = "Verbal" })).StatusCode);
    }

    [Fact]
    public async Task Consent_templates_settings_and_outbox_are_isolated()
    {
        var a = await OwnerAsync();
        var (b, _) = await Seed.RegisterOwnerAsync(f);
        var patient = await Seed.CreatePatientAsync(a, phone: Phone);
        await ConsentAsync(a, patient);
        var id = (await PrepareAsync(a, patient)).GetProperty("messageId").GetGuid();
        await a.ReadAsync<JsonElement>(await a.PutAsync("/api/messages/templates/Reminder/ru", new { body = "Org A only {firstName}" }));

        Assert.Empty(await ListAsync(b));
        Assert.Equal(HttpStatusCode.NotFound, (await b.PostAsync($"/api/messages/{id}/status", new { status = "Cancelled" })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await b.GetAsync($"/api/messages/consents/{patient}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await b.PostAsync("/api/messages", new { patientId = patient, kind = "FollowUp" })).StatusCode);
        Assert.DoesNotContain("Org A only", await (await b.GetAsync("/api/messages/templates")).Content.ReadAsStringAsync());
        var settings = await b.ReadAsync<JsonElement>(await b.GetAsync("/api/messages/settings"));
        Assert.StartsWith("21:00", settings.GetProperty("quietStart").GetString());
        Assert.False(settings.GetProperty("gatewayConnected").GetBoolean());
    }

    [Fact]
    public async Task Templates_refuse_unknown_placeholders()
    {
        var owner = await OwnerAsync();
        var r = await owner.PutAsync("/api/messages/templates/Reminder/ru", new { body = "{diagnosis}" });
        Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
    }
}
