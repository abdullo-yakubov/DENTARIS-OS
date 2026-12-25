using System.Net;
using System.Text.Json;

namespace Tabassum.IntegrationTests;

/// <summary>Negative-path security checks against the real pipeline (ASVS-oriented). Lives here until tests/Security gets its own host.</summary>
[Collection("api")]
public class SecurityTests(TabassumFactory f)
{
    [Theory]
    [InlineData("/api/patients")]
    [InlineData("/api/appointments?from=2030-01-01T00:00:00Z&to=2030-01-02T00:00:00Z")]
    [InlineData("/api/users")]
    [InlineData("/api/audit")]
    [InlineData("/api/patients/00000000-0000-0000-0000-000000000001/records")]
    [InlineData("/api/patients/00000000-0000-0000-0000-000000000001/chart")]
    public async Task Anonymous_requests_are_rejected(string url)
    {
        var c = f.NewClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await c.GetAsync(url)).StatusCode);
    }

    [Fact]
    public async Task State_changing_clinical_calls_without_csrf_token_are_rejected()
    {
        var (owner, _) = await Seed.RegisterOwnerAsync(f);
        var p = await Seed.CreatePatientAsync(owner);
        var r = await owner.SendAsync(HttpMethod.Post, $"/api/patients/{p}/records", new { type = "Note", title = "t", content = "c" }, csrf: false);
        Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
    }

    [Fact]
    public async Task Session_cookie_is_httponly_samesite_strict()
    {
        var (_, email) = await Seed.RegisterOwnerAsync(f);
        var c = f.NewClient();
        var r = await c.LoginAsync(email, Seed.Password);
        var cookies = r.Headers.GetValues("Set-Cookie").ToList();
        Assert.NotEmpty(cookies);
        Assert.All(cookies, ck =>
        {
            Assert.Contains("httponly", ck, StringComparison.OrdinalIgnoreCase);
            Assert.Contains("samesite=strict", ck, StringComparison.OrdinalIgnoreCase);
        });
    }

    [Fact]
    public async Task Responses_carry_hardening_headers_and_no_server_banner()
    {
        var c = f.NewClient();
        var r = await c.GetAsync("/api/patients");
        Assert.True(r.Headers.Contains("Content-Security-Policy"));
        Assert.True(r.Headers.Contains("X-Content-Type-Options"));
        Assert.False(r.Headers.Contains("X-Powered-By"));
    }

    [Fact]
    public async Task Record_cannot_be_read_through_another_patients_url()
    {
        var (owner, _) = await Seed.RegisterOwnerAsync(f);
        var p1 = await Seed.CreatePatientAsync(owner, "One", "A");
        var p2 = await Seed.CreatePatientAsync(owner, "Two", "B");
        var rec = await owner.ReadAsync<JsonElement>(await owner.PostAsync($"/api/patients/{p1}/records", new { type = "Note", title = "t", content = "c" }));
        var id = rec.GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.NotFound, (await owner.GetAsync($"/api/patients/{p2}/records/{id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await owner.PostAsync($"/api/patients/{p2}/records/{id}/approve")).StatusCode);
    }

    [Fact]
    public async Task Clinical_reads_and_writes_are_audited_without_content()
    {
        var (owner, _) = await Seed.RegisterOwnerAsync(f);
        var p = await Seed.CreatePatientAsync(owner);
        const string secret = "TOP-SECRET-DIAGNOSIS-TEXT";
        var rec = await owner.ReadAsync<JsonElement>(await owner.PostAsync($"/api/patients/{p}/records", new { type = "Note", title = "t", content = secret }));
        await owner.GetAsync($"/api/patients/{p}/records/{rec.GetProperty("id").GetGuid()}");
        var raw = await (await owner.GetAsync("/api/audit")).Content.ReadAsStringAsync();
        Assert.Contains("clinical.record.created", raw);
        Assert.Contains("clinical.", raw);
        Assert.DoesNotContain(secret, raw);
    }

    [Fact]
    public async Task Error_responses_do_not_leak_internals()
    {
        var (owner, _) = await Seed.RegisterOwnerAsync(f);
        var r = await owner.GetAsync($"/api/patients/{Guid.NewGuid()}/records");
        var body = await r.Content.ReadAsStringAsync();
        Assert.DoesNotContain("Npgsql", body);
        Assert.DoesNotContain("   at ", body);
        Assert.DoesNotContain("Exception", body);
    }
}
