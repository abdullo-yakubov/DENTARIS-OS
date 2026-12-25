using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace Tabassum.IntegrationTests;

[Collection("api")]
public class BookingTests(TabassumFactory f)
{
    private sealed record Clinic(ApiClient Owner, string Slug, Guid DentistId);

    private static string Unique() => Guid.NewGuid().ToString("N")[..10];
    private static string Public(string slug) => $"/api/public/booking/{slug}";
    /// <summary>09:00 clinic time (Asia/Dushanbe) two days ahead.</summary>
    private static DateTimeOffset Slot(int hourUtc = 4) => Seed.Slot(2, hourUtc);
    private static string Day(DateTimeOffset at) => at.ToOffset(TimeSpan.FromHours(5)).ToString("yyyy-MM-dd");

    private static object Settings(string slug, bool enabled = true, int lead = 0, int horizon = 14, uint version = 0, int? holdMinutes = null) =>
        new { slug, enabled, durationMinutes = 30, horizonDays = horizon, leadHours = lead, message = "Welcome", version, holdMinutes };

    private static object Request(Guid dentist, DateTimeOffset at, string phone = "+992 90 111 22 33", bool consent = true, string? website = null) =>
        new { dentistId = dentist, startsAt = at, lastName = "Booker", firstName = "Test", phone, comment = "Check-up", consent, website };

    private async Task<Clinic> SetupAsync(int lead = 0, int horizon = 14, bool enabled = true, int? holdMinutes = null)
    {
        var (owner, _) = await Seed.RegisterOwnerAsync(f);
        var dentist = await Seed.CreateUserAsync(owner, "Dentist");
        var slug = "c-" + Unique();
        await owner.ReadAsync<JsonElement>(await owner.PutAsync("/api/booking/settings", Settings(slug, enabled, lead, horizon, holdMinutes: holdMinutes)));
        return new Clinic(owner, slug, dentist.Id);
    }

    /// <summary>Reads a plain array or the items of a page.</summary>
    private static async Task<List<JsonElement>> ArrayAsync(ApiClient c, string url)
    {
        var body = await c.ReadAsync<JsonElement>(await c.GetAsync(url));
        return (body.ValueKind == JsonValueKind.Array ? body : body.GetProperty("items")).EnumerateArray().ToList();
    }

    private async Task<List<DateTimeOffset>> SlotsAsync(Clinic c, DateTimeOffset day) =>
        (await ArrayAsync(f.NewClient(), $"{Public(c.Slug)}/slots?date={Day(day)}&dentistId={c.DentistId}"))
            .Select(x => x.GetProperty("startsAt").GetDateTimeOffset()).ToList();

    private async Task<Guid> SubmitAsync(Clinic c, DateTimeOffset at, string phone = "+992 90 111 22 33")
    {
        var r = await f.NewClient().PostAsync($"{Public(c.Slug)}/requests", Request(c.DentistId, at, phone));
        Assert.Equal(HttpStatusCode.Created, r.StatusCode);
        var reference = (await r.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("reference").GetString();
        var rows = await ArrayAsync(c.Owner, "/api/booking/requests?status=New");
        return rows.Single(x => x.GetProperty("reference").GetString() == reference).GetProperty("id").GetGuid();
    }

    [Fact]
    public async Task Visitor_sees_free_times_and_staff_confirm_with_a_new_patient()
    {
        var c = await SetupAsync();
        var anonymous = f.NewClient();
        var info = await anonymous.ReadAsync<JsonElement>(await anonymous.GetAsync(Public(c.Slug)));
        Assert.Equal("Asia/Dushanbe", info.GetProperty("timeZone").GetString());
        Assert.Contains(info.GetProperty("dentists").EnumerateArray(), d => d.GetProperty("id").GetGuid() == c.DentistId);
        Assert.Contains(Slot(), await SlotsAsync(c, Slot()));

        var id = await SubmitAsync(c, Slot());
        var confirmed = await c.Owner.ReadAsync<JsonElement>(await c.Owner.PostAsync($"/api/booking/requests/{id}/confirm", new { }));
        Assert.Equal("Confirmed", confirmed.GetProperty("status").GetString());
        Assert.NotEqual(Guid.Empty, confirmed.GetProperty("patientId").GetGuid());
        Assert.DoesNotContain(Slot(), await SlotsAsync(c, Slot()));

        var again = await c.Owner.PostAsync($"/api/booking/requests/{id}/confirm", new { });
        Assert.Equal(HttpStatusCode.Conflict, again.StatusCode);
        var decline = await c.Owner.PostAsync($"/api/booking/requests/{id}/decline", new { reason = "Too late" });
        Assert.Equal(HttpStatusCode.Conflict, decline.StatusCode);
    }

    [Fact]
    public async Task Existing_patient_is_matched_by_phone_and_reused()
    {
        var c = await SetupAsync();
        var patient = await Seed.CreatePatientAsync(c.Owner, "Existing", "Person", "+992 90 111 22 33");
        var id = await SubmitAsync(c, Slot());

        var row = (await ArrayAsync(c.Owner, "/api/booking/requests?status=New")).Single();
        Assert.True(row.GetProperty("slotFree").GetBoolean());
        Assert.Equal(patient, row.GetProperty("matches").EnumerateArray().Single().GetProperty("patientId").GetGuid());

        var confirmed = await c.Owner.ReadAsync<JsonElement>(await c.Owner.PostAsync($"/api/booking/requests/{id}/confirm", new { patientId = patient }));
        Assert.Equal(patient, confirmed.GetProperty("patientId").GetGuid());
        var list = await c.Owner.ReadAsync<JsonElement>(await c.Owner.GetAsync("/api/patients"));
        Assert.Equal(1, list.GetProperty("total").GetInt32());
    }

    [Fact]
    public async Task Busy_slot_on_confirm_is_a_conflict_and_creates_nothing()
    {
        // Without a hold two clients can ask for one time; the hold itself is covered separately.
        var c = await SetupAsync(holdMinutes: 0);
        var first = await SubmitAsync(c, Slot(), "+992 90 000 00 01");
        var second = await SubmitAsync(c, Slot(), "+992 90 000 00 02");
        await c.Owner.ReadAsync<JsonElement>(await c.Owner.PostAsync($"/api/booking/requests/{first}/confirm", new { }));

        var row = (await ArrayAsync(c.Owner, "/api/booking/requests?status=New")).Single();
        Assert.False(row.GetProperty("slotFree").GetBoolean());
        var r = await c.Owner.PostAsync($"/api/booking/requests/{second}/confirm", new { });
        Assert.Equal(HttpStatusCode.Conflict, r.StatusCode);
        var patients = await c.Owner.ReadAsync<JsonElement>(await c.Owner.GetAsync("/api/patients"));
        Assert.Equal(1, patients.GetProperty("total").GetInt32()); // the second patient was rolled back

        var moved = await c.Owner.PostAsync($"/api/booking/requests/{second}/confirm", new { startsAt = Slot(5) });
        Assert.Equal(HttpStatusCode.OK, moved.StatusCode);
    }

    [Fact]
    public async Task Unknown_and_disabled_addresses_look_the_same()
    {
        var disabled = await SetupAsync(enabled: false);
        var anonymous = f.NewClient();
        foreach (var slug in new[] { disabled.Slug, "no-such-" + Unique() })
        {
            Assert.Equal(HttpStatusCode.NotFound, (await anonymous.GetAsync(Public(slug))).StatusCode);
            Assert.Equal(HttpStatusCode.NotFound, (await anonymous.GetAsync($"{Public(slug)}/slots?date={Day(Slot())}")).StatusCode);
            Assert.Equal(HttpStatusCode.NotFound, (await anonymous.PostAsync($"{Public(slug)}/requests", Request(disabled.DentistId, Slot()))).StatusCode);
        }
    }

    [Fact]
    public async Task Honeypot_answers_success_and_stores_nothing()
    {
        var c = await SetupAsync();
        var r = await f.NewClient().PostAsync($"{Public(c.Slug)}/requests", Request(c.DentistId, Slot(), website: "https://spam.example"));
        Assert.Equal(HttpStatusCode.Created, r.StatusCode);
        Assert.Empty(await ArrayAsync(c.Owner, "/api/booking/requests"));
    }

    [Fact]
    public async Task Consent_and_phone_are_required()
    {
        var c = await SetupAsync();
        var anonymous = f.NewClient();
        var url = $"{Public(c.Slug)}/requests";
        Assert.Equal(HttpStatusCode.BadRequest, (await anonymous.PostAsync(url, Request(c.DentistId, Slot(), consent: false))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await anonymous.PostAsync(url, Request(c.DentistId, Slot(), phone: "12"))).StatusCode);
    }

    [Fact]
    public async Task Lead_time_and_horizon_are_enforced()
    {
        var c = await SetupAsync(lead: 72, horizon: 5);
        var anonymous = f.NewClient();
        Assert.Empty(await SlotsAsync(c, Seed.Slot(1, 4)));
        Assert.Empty(await SlotsAsync(c, Seed.Slot(9, 4)));
        foreach (var at in new[] { Seed.Slot(1, 4), Seed.Slot(9, 4) })
            Assert.Equal(HttpStatusCode.Conflict, (await anonymous.PostAsync($"{Public(c.Slug)}/requests", Request(c.DentistId, at))).StatusCode);
        Assert.NotEmpty(await SlotsAsync(c, Seed.Slot(4, 4)));
    }

    [Fact]
    public async Task A_busy_time_cannot_be_requested()
    {
        var c = await SetupAsync();
        var patient = await Seed.CreatePatientAsync(c.Owner);
        var booked = await c.Owner.PostAsync("/api/appointments", new { patientId = patient, dentistId = c.DentistId, startsAt = Slot(), durationMinutes = 30 });
        Assert.True(booked.IsSuccessStatusCode);
        var r = await f.NewClient().PostAsync($"{Public(c.Slug)}/requests", Request(c.DentistId, Slot()));
        Assert.Equal(HttpStatusCode.Conflict, r.StatusCode);
    }

    [Fact]
    public async Task One_phone_cannot_pile_up_new_requests()
    {
        var c = await SetupAsync();
        for (var i = 0; i < 3; i++) await SubmitAsync(c, Slot(4 + i));
        var r = await f.NewClient().PostAsync($"{Public(c.Slug)}/requests", Request(c.DentistId, Slot(8)));
        Assert.Equal(HttpStatusCode.Conflict, r.StatusCode);
    }

    [Fact]
    public async Task Another_tenant_sees_and_changes_nothing()
    {
        var a = await SetupAsync();
        var b = await SetupAsync();
        var id = await SubmitAsync(a, Slot());

        Assert.Empty(await ArrayAsync(b.Owner, "/api/booking/requests"));
        var count = await b.Owner.ReadAsync<JsonElement>(await b.Owner.GetAsync("/api/booking/requests/count"));
        Assert.Equal(0, count.GetProperty("new").GetInt32());
        Assert.Equal(HttpStatusCode.NotFound, (await b.Owner.PostAsync($"/api/booking/requests/{id}/confirm", new { })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await b.Owner.PostAsync($"/api/booking/requests/{id}/decline", new { reason = "no" })).StatusCode);
        // A dentist of another organization cannot be requested through this address.
        var foreign = await f.NewClient().PostAsync($"{Public(b.Slug)}/requests", Request(a.DentistId, Slot()));
        Assert.Equal(HttpStatusCode.Conflict, foreign.StatusCode);
        // Signed-in staff of another organization get the same public data as any visitor.
        var seen = await b.Owner.ReadAsync<JsonElement>(await b.Owner.GetAsync(Public(a.Slug)));
        Assert.Contains(seen.GetProperty("dentists").EnumerateArray(), d => d.GetProperty("id").GetGuid() == a.DentistId);

        var taken = await b.Owner.GetAsync("/api/booking/settings");
        var version = (await b.Owner.ReadAsync<JsonElement>(taken)).GetProperty("version").GetUInt32();
        var steal = await b.Owner.PutAsync("/api/booking/settings", Settings(a.Slug, version: version));
        Assert.Equal(HttpStatusCode.Conflict, steal.StatusCode);
    }

    [Fact]
    public async Task Permissions_are_checked()
    {
        var c = await SetupAsync();
        var id = await SubmitAsync(c, Slot());
        var anonymous = f.NewClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync("/api/booking/requests")).StatusCode);

        var (_, email) = await Seed.CreateUserAsync(c.Owner, "Manager");
        var manager = f.NewClient();
        await manager.LoginAsync(email, Seed.Password);
        Assert.Equal(HttpStatusCode.OK, (await manager.GetAsync("/api/booking/requests")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await manager.GetAsync("/api/booking/settings")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await manager.PostAsync($"/api/booking/requests/{id}/confirm", new { })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await manager.PostAsync($"/api/booking/requests/{id}/decline", new { reason = "no" })).StatusCode);
    }

    [Fact]
    public async Task Patient_saved_with_a_local_number_is_matched_by_an_international_one()
    {
        var c = await SetupAsync();
        var patient = await Seed.CreatePatientAsync(c.Owner, "Local", "Number", "90 111 22 33");
        await SubmitAsync(c, Slot(), "+992 90 111 22 33");

        var row = (await ArrayAsync(c.Owner, "/api/booking/requests?status=New")).Single();
        Assert.Equal(patient, row.GetProperty("matches").EnumerateArray().Single().GetProperty("patientId").GetGuid());
    }

    private static async Task<string?> CodeAsync(HttpResponseMessage r) =>
        (await r.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("code").GetString();

    [Fact]
    public async Task Pending_request_holds_the_time_for_the_public_but_not_for_staff()
    {
        var c = await SetupAsync();
        await SubmitAsync(c, Slot(), "+992 90 000 00 01");
        Assert.DoesNotContain(Slot(), await SlotsAsync(c, Slot()));

        var taken = await f.NewClient().PostAsync($"{Public(c.Slug)}/requests", Request(c.DentistId, Slot(), "+992 90 000 00 02"));
        Assert.Equal(HttpStatusCode.Conflict, taken.StatusCode);
        Assert.Equal("booking.slot_gone", await CodeAsync(taken));

        var from = Uri.EscapeDataString(Slot().ToString("O"));
        var to = Uri.EscapeDataString(Slot(5).ToString("O"));
        Assert.Single(await ArrayAsync(c.Owner, $"/api/booking/holds?from={from}&to={to}"));
        var row = (await ArrayAsync(c.Owner, "/api/booking/requests?status=New")).Single();
        Assert.NotEqual(JsonValueKind.Null, row.GetProperty("heldUntil").ValueKind);
        Assert.True(row.GetProperty("slotFree").GetBoolean());

        // Staff keep the last word: the held time can still be booked directly.
        var patient = await Seed.CreatePatientAsync(c.Owner, "Staff", "Booked");
        await c.Owner.ReadAsync<JsonElement>(await c.Owner.PostAsync("/api/appointments",
            new { patientId = patient, dentistId = c.DentistId, startsAt = Slot(), durationMinutes = 30 }));
    }

    [Fact]
    public async Task Simultaneous_requests_for_one_time_create_only_one()
    {
        var c = await SetupAsync();
        var results = await Task.WhenAll(Enumerable.Range(1, 4).Select(i =>
            f.NewClient().PostAsync($"{Public(c.Slug)}/requests", Request(c.DentistId, Slot(), $"+992 90 000 01 0{i}"))));
        Assert.Single(results, r => r.StatusCode == HttpStatusCode.Created);
        Assert.Equal(3, results.Count(r => r.StatusCode == HttpStatusCode.Conflict));
    }

    [Fact]
    public async Task Request_list_is_paged()
    {
        var c = await SetupAsync();
        for (var i = 0; i < 3; i++) await SubmitAsync(c, Slot(4 + i));
        var first = await c.Owner.ReadAsync<JsonElement>(await c.Owner.GetAsync("/api/booking/requests?status=New&take=2"));
        Assert.Equal(2, first.GetProperty("items").GetArrayLength());
        Assert.True(first.GetProperty("hasMore").GetBoolean());
        var rest = await c.Owner.ReadAsync<JsonElement>(await c.Owner.GetAsync("/api/booking/requests?status=New&skip=2&take=2"));
        Assert.Equal(1, rest.GetProperty("items").GetArrayLength());
        Assert.False(rest.GetProperty("hasMore").GetBoolean());
    }
}
