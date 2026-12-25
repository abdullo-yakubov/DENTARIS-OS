using System.Net.Http.Json;
using System.Net;
using System.Text.Json;
using Tabassum.Domain.Common;
using Tabassum.Infrastructure.Persistence;
using Microsoft.Extensions.DependencyInjection;

namespace Tabassum.IntegrationTests;

[Collection("api")]
public class EndToEndTests(TabassumFactory f)
{
    [Fact]
    public async Task Health_endpoints_are_available_and_security_headers_present()
    {
        var c = f.NewClient();
        Assert.Equal(HttpStatusCode.OK, (await c.Http.GetAsync("/health/live")).StatusCode);
        var ready = await c.Http.GetAsync("/health/ready");
        Assert.Equal(HttpStatusCode.OK, ready.StatusCode);
        Assert.Contains("frame-ancestors 'none'", ready.Headers.GetValues("Content-Security-Policy").Single());
        Assert.Equal("nosniff", ready.Headers.GetValues("X-Content-Type-Options").Single());
    }

    [Fact]
    public async Task First_launch_to_appointment_scenario()
    {
        var (owner, _) = await Seed.RegisterOwnerAsync(f);

        var me = await owner.ReadAsync<JsonElement>(await owner.GetAsync("/api/auth/me"));
        Assert.Contains("Owner", me.GetProperty("roles").EnumerateArray().Select(x => x.GetString()));

        var settings = await owner.ReadAsync<JsonElement>(await owner.GetAsync("/api/clinic"));
        Assert.Equal("Asia/Dushanbe", settings.GetProperty("timeZoneId").GetString());
        Assert.Equal("TJS", settings.GetProperty("currencyCode").GetString());

        var upd = await owner.PutAsync("/api/clinic", new
        {
            organizationName = "Smile Dental", currencyCode = "tjs", defaultLocale = "tg", timeZoneId = "Asia/Dushanbe",
            clinicName = "Smile Center", address = "Dushanbe", phone = "+992 900 00 00 00", email = "info@example.test",
            workdayStart = "08:30", workdayEnd = "19:00", slotMinutes = 20,
        });
        var updated = await owner.ReadAsync<JsonElement>(upd);
        Assert.Equal("TJS", updated.GetProperty("currencyCode").GetString());
        Assert.Equal("08:30", updated.GetProperty("workdayStart").GetString());

        var (dentistId, _) = await Seed.CreateUserAsync(owner, "Dentist");
        var patientId = await Seed.CreatePatientAsync(owner);

        var start = Seed.Slot(1, 5);
        var created = await owner.PostAsync("/api/appointments", new { patientId, dentistId, startsAt = start, durationMinutes = 30, reason = "Consultation" });
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);

        var list = await owner.ReadAsync<JsonElement>(await owner.GetAsync($"/api/appointments?from={Uri.EscapeDataString(start.AddHours(-1).ToString("O"))}&to={Uri.EscapeDataString(start.AddHours(2).ToString("O"))}"));
        Assert.Equal(1, list.GetArrayLength());
        Assert.Equal("Rahimov Farrukh", list[0].GetProperty("patientName").GetString());
    }

    [Fact]
    public async Task Unauthenticated_and_missing_csrf_are_rejected()
    {
        var c = f.NewClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await c.GetAsync("/api/patients")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await c.GetAsync("/api/auth/me")).StatusCode);

        var (owner, _) = await Seed.RegisterOwnerAsync(f);
        var noToken = await owner.SendAsync(HttpMethod.Post, "/api/patients", new { lastName = "A", firstName = "B" }, csrf: false);
        Assert.Equal(HttpStatusCode.BadRequest, noToken.StatusCode);
    }

    [Fact]
    public async Task Weak_password_is_rejected_and_login_never_reveals_which_part_is_wrong()
    {
        var c = f.NewClient();
        await c.RefreshCsrfAsync();
        var weak = await c.PostAsync("/api/setup/organization", new { organizationName = "X", clinicName = "Y", adminFullName = "Z", adminEmail = "weak@example.test", adminPassword = "short" });
        Assert.Equal(HttpStatusCode.BadRequest, weak.StatusCode);

        var (_, email) = await Seed.RegisterOwnerAsync(f);
        var wrongPw = await f.NewClient().LoginAsync(email, "Wrong-Password-1");
        var wrongUser = await f.NewClient().LoginAsync("nobody@example.test", "Wrong-Password-1");
        Assert.Equal(HttpStatusCode.Unauthorized, wrongPw.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, wrongUser.StatusCode);
        Assert.Equal((await wrongPw.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("title").GetString(), (await wrongUser.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("title").GetString());
    }

    [Fact]
    public async Task Account_is_locked_after_repeated_failures_even_with_correct_password()
    {
        var (owner, _) = await Seed.RegisterOwnerAsync(f);
        var (_, email) = await Seed.CreateUserAsync(owner, "Receptionist");
        var victim = f.NewClient();
        for (var i = 0; i < 5; i++) Assert.Equal(HttpStatusCode.Unauthorized, (await victim.LoginAsync(email, "Wrong-Password-1")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await victim.LoginAsync(email, Seed.Password)).StatusCode);
    }

    [Fact]
    public async Task Role_permissions_are_enforced_on_the_server()
    {
        var (owner, _) = await Seed.RegisterOwnerAsync(f);
        var (_, recEmail) = await Seed.CreateUserAsync(owner, "Receptionist");
        var (_, mgrEmail) = await Seed.CreateUserAsync(owner, "Manager");

        var rec = f.NewClient(); await rec.LoginAsync(recEmail, Seed.Password);
        Assert.Equal(HttpStatusCode.Forbidden, (await rec.GetAsync("/api/users")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await rec.PutAsync("/api/clinic", new { })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await rec.GetAsync("/api/patients")).StatusCode);

        var mgr = f.NewClient(); await mgr.LoginAsync(mgrEmail, Seed.Password);
        Assert.Equal(HttpStatusCode.OK, (await mgr.GetAsync("/api/patients")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await mgr.PostAsync("/api/patients", new { lastName = "A", firstName = "B" })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await mgr.GetAsync("/api/audit")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await rec.GetAsync("/api/audit")).StatusCode);
    }

    [Fact]
    public async Task Deactivated_user_session_is_revoked()
    {
        var (owner, _) = await Seed.RegisterOwnerAsync(f);
        var (id, email) = await Seed.CreateUserAsync(owner, "Receptionist");
        var rec = f.NewClient(); await rec.LoginAsync(email, Seed.Password);
        Assert.Equal(HttpStatusCode.OK, (await rec.GetAsync("/api/patients")).StatusCode);

        Assert.Equal(HttpStatusCode.NoContent, (await owner.PutAsync($"/api/users/{id}/active", new { isActive = false })).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await rec.GetAsync("/api/patients")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await f.NewClient().LoginAsync(email, Seed.Password)).StatusCode);
    }

    [Fact]
    public async Task Owner_cannot_deactivate_self()
    {
        var (owner, _) = await Seed.RegisterOwnerAsync(f);
        var me = await owner.ReadAsync<JsonElement>(await owner.GetAsync("/api/auth/me"));
        var r = await owner.PutAsync($"/api/users/{me.GetProperty("id").GetGuid()}/active", new { isActive = false });
        Assert.Equal(HttpStatusCode.Conflict, r.StatusCode);
    }

    [Fact]
    public async Task Patient_search_pagination_and_duplicate_detection()
    {
        var (c, _) = await Seed.RegisterOwnerAsync(f);
        await Seed.CreatePatientAsync(c, "Каримов", "Фёдор", "+992 93 111 22 33");
        await Seed.CreatePatientAsync(c, "Саидов", "Умар", "+992 93 444 55 66");

        var byName = await c.ReadAsync<JsonElement>(await c.GetAsync("/api/patients?q=" + Uri.EscapeDataString("федор кари")));
        Assert.Equal(1, byName.GetProperty("total").GetInt32());
        var byPhone = await c.ReadAsync<JsonElement>(await c.GetAsync("/api/patients?q=4445566"));
        Assert.Equal("Саидов", byPhone.GetProperty("items")[0].GetProperty("lastName").GetString());
        var wildcard = await c.ReadAsync<JsonElement>(await c.GetAsync("/api/patients?q=" + Uri.EscapeDataString("%")));
        Assert.Equal(0, wildcard.GetProperty("total").GetInt32()); // LIKE wildcards are escaped
        var paged = await c.ReadAsync<JsonElement>(await c.GetAsync("/api/patients?pageSize=100000"));
        Assert.Equal(100, paged.GetProperty("pageSize").GetInt32());

        var dup = await c.PostAsync("/api/patients", new { lastName = "Каримов", firstName = "Фёдор", birthDate = "1990-05-17", phone = "+992931112233" });
        var body = await c.ReadAsync<JsonElement>(dup);
        Assert.True(body.GetProperty("possibleDuplicates").GetArrayLength() >= 1);
        var all = await c.ReadAsync<JsonElement>(await c.GetAsync("/api/patients"));
        Assert.Equal(3, all.GetProperty("total").GetInt32()); // reported, never merged automatically
    }

    [Fact]
    public async Task Patient_validation_errors_return_400()
    {
        var (c, _) = await Seed.RegisterOwnerAsync(f);
        var r = await c.PostAsync("/api/patients", new { lastName = "", firstName = "X", birthDate = "2999-01-01", email = "nope" });
        Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
        var body = await r.Content.ReadAsStringAsync();
        Assert.True(body.Contains("lastname", StringComparison.OrdinalIgnoreCase), body); Assert.Contains("lastname", body, StringComparison.OrdinalIgnoreCase); Assert.Contains("birthdate", body, StringComparison.OrdinalIgnoreCase); Assert.Contains("email", body, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task Audit_trail_records_actions_without_sensitive_content()
    {
        var (c, _) = await Seed.RegisterOwnerAsync(f);
        var id = await Seed.CreatePatientAsync(c, "Auditov", "Test", "+992 90 000 11 22");
        await c.GetAsync($"/api/patients/{id}");
        var text = await (await c.GetAsync("/api/audit")).Content.ReadAsStringAsync();
        Assert.Contains("patient.created", text); Assert.Contains("patient.viewed", text); Assert.Contains("auth.login", text);
        Assert.DoesNotContain("Auditov", text); Assert.DoesNotContain("Correct-Horse", text); Assert.DoesNotContain("900001122", text);
    }

    [Fact]
    public async Task Every_tenant_owned_entity_has_a_global_query_filter()
    {
        using var scope = f.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<TabassumDbContext>();
        var missing = db.Model.GetEntityTypes()
            .Where(t => typeof(ITenantOwned).IsAssignableFrom(t.ClrType) && !t.GetDeclaredQueryFilters().Any())
            .Select(t => t.ClrType.Name).ToList();
        Assert.Empty(missing);
    }
}
