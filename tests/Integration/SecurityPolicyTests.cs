using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text.Json;

namespace Tabassum.IntegrationTests;

/// <summary>MFA requirement enforced by the server, and the administrator reset of a second factor.</summary>
[Collection("api")]
public class SecurityPolicyTests(TabassumFactory f)
{
    private static string Totp(string base32)
    {
        const string alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
        var bits = string.Concat(base32.Replace(" ", "").ToUpperInvariant().TrimEnd('=').Select(c => Convert.ToString(alphabet.IndexOf(c), 2).PadLeft(5, '0')));
        var key = Enumerable.Range(0, bits.Length / 8).Select(i => Convert.ToByte(bits.Substring(i * 8, 8), 2)).ToArray();
        var msg = BitConverter.GetBytes(DateTimeOffset.UtcNow.ToUnixTimeSeconds() / 30);
        if (BitConverter.IsLittleEndian) Array.Reverse(msg);
        var h = HMACSHA1.HashData(key, msg);
        var o = h[^1] & 0xf;
        var bin = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
        return (bin % 1_000_000).ToString("D6");
    }

    private async Task<(ApiClient Client, Guid Id, string Email)> StaffAsync(ApiClient owner, string role)
    {
        var (id, email) = await Seed.CreateUserAsync(owner, role);
        var c = f.NewClient();
        await c.RefreshCsrfAsync();
        Assert.Equal(HttpStatusCode.OK, (await c.LoginAsync(email, Seed.Password)).StatusCode);
        return (c, id, email);
    }

    private static async Task EnrolAsync(ApiClient c)
    {
        var setup = await c.ReadAsync<JsonElement>(await c.PostAsync("/api/auth/mfa/setup"));
        await c.ReadAsync<JsonElement>(await c.PostAsync("/api/auth/mfa/enable", new { code = Totp(setup.GetProperty("sharedKey").GetString()!) }));
    }

    private static async Task<string?> CodeOf(HttpResponseMessage r)
    {
        var body = await r.Content.ReadFromJsonAsync<JsonElement>();
        return body.TryGetProperty("code", out var code) ? code.GetString() : null;
    }

    private static Task<HttpResponseMessage> RequireAsync(ApiClient owner, int graceDays, params string[] roles) =>
        owner.PutAsync("/api/security/mfa-policy", new { requiredRoles = roles, gracePeriodDays = graceDays });

    [Fact]
    public async Task Policy_is_off_by_default_and_needs_clinic_manage()
    {
        var (owner, _) = await Seed.RegisterOwnerAsync(f);
        var policy = await owner.ReadAsync<JsonElement>(await owner.GetAsync("/api/security/mfa-policy"));
        Assert.Equal(0, policy.GetProperty("requiredRoles").GetArrayLength());
        Assert.False(policy.GetProperty("callerHasMfa").GetBoolean());

        var (dentist, _, _) = await StaffAsync(owner, "Dentist");
        Assert.Equal(HttpStatusCode.Forbidden, (await dentist.GetAsync("/api/security/mfa-policy")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await RequireAsync(dentist, 0, "Owner")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await RequireAsync(owner, 999, "Owner")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await RequireAsync(owner, 1, "Superuser")).StatusCode);
    }

    [Fact]
    public async Task After_the_deadline_only_enrolment_and_own_profile_are_available()
    {
        var (owner, _) = await Seed.RegisterOwnerAsync(f);
        var (dentist, _, _) = await StaffAsync(owner, "Dentist");
        Assert.True((await RequireAsync(owner, 0, "Dentist")).IsSuccessStatusCode);

        var refused = await dentist.GetAsync("/api/patients");
        Assert.Equal(HttpStatusCode.Forbidden, refused.StatusCode);
        Assert.Equal("security.mfa_required", await CodeOf(refused));
        Assert.Equal(HttpStatusCode.OK, (await dentist.GetAsync("/api/auth/me")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await dentist.GetAsync("/api/auth/mfa")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await dentist.GetAsync("/api/profile")).StatusCode);
        var requirement = await dentist.ReadAsync<JsonElement>(await dentist.GetAsync("/api/auth/mfa/requirement"));
        Assert.True(requirement.GetProperty("enforced").GetBoolean());

        // The owner is not in a required role.
        Assert.Equal(HttpStatusCode.OK, (await owner.GetAsync("/api/patients")).StatusCode);

        await EnrolAsync(dentist);
        Assert.Equal(HttpStatusCode.OK, (await dentist.GetAsync("/api/patients")).StatusCode);
    }

    [Fact]
    public async Task Nothing_is_blocked_during_the_grace_period_or_in_another_organization()
    {
        var (owner, _) = await Seed.RegisterOwnerAsync(f);
        var (dentist, _, _) = await StaffAsync(owner, "Dentist");
        Assert.True((await RequireAsync(owner, 30, "Dentist")).IsSuccessStatusCode);
        Assert.Equal(HttpStatusCode.OK, (await dentist.GetAsync("/api/patients")).StatusCode);

        var (other, _) = await Seed.RegisterOwnerAsync(f);
        var theirs = await other.ReadAsync<JsonElement>(await other.GetAsync("/api/security/mfa-policy"));
        Assert.Equal(0, theirs.GetProperty("requiredRoles").GetArrayLength());
    }

    [Fact]
    public async Task Reset_needs_password_and_reason_ends_sessions_and_is_audited()
    {
        var (owner, _) = await Seed.RegisterOwnerAsync(f);
        var (dentist, dentistId, _) = await StaffAsync(owner, "Dentist");
        await EnrolAsync(dentist);
        var url = $"/api/users/{dentistId}/mfa/reset";

        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PostAsync(url, new { password = Seed.Password, reason = " " })).StatusCode);
        var wrong = await owner.PostAsync(url, new { password = "Wrong-Password-1", reason = "Lost phone" });
        Assert.Equal(HttpStatusCode.Conflict, wrong.StatusCode);
        Assert.Equal("security.password_invalid", await CodeOf(wrong));

        Assert.Equal(HttpStatusCode.NoContent, (await owner.PostAsync(url, new { password = Seed.Password, reason = "Lost phone" })).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await dentist.GetAsync("/api/patients")).StatusCode);

        var states = await owner.ReadAsync<JsonElement>(await owner.GetAsync("/api/users/mfa"));
        Assert.False(states.EnumerateArray().Single(u => u.GetProperty("userId").GetGuid() == dentistId).GetProperty("enabled").GetBoolean());
        var audit = await owner.ReadAsync<JsonElement>(await owner.GetAsync("/api/audit"));
        Assert.Contains(audit.EnumerateArray(), a => a.GetProperty("action").GetString() == "user.mfa_reset");
    }

    [Fact]
    public async Task Reset_is_refused_for_oneself_for_an_owner_by_an_administrator_and_across_organizations()
    {
        var (owner, _) = await Seed.RegisterOwnerAsync(f);
        var ownerId = (await owner.ReadAsync<JsonElement>(await owner.GetAsync("/api/auth/me"))).GetProperty("id").GetGuid();
        await EnrolAsync(owner);
        var (admin, adminId, _) = await StaffAsync(owner, "Administrator");
        var body = new { password = Seed.Password, reason = "Lost phone" };

        Assert.Equal(HttpStatusCode.Forbidden, (await admin.PostAsync($"/api/users/{ownerId}/mfa/reset", body)).StatusCode);
        var self = await admin.PostAsync($"/api/users/{adminId}/mfa/reset", body);
        Assert.Equal("security.mfa_reset_self", await CodeOf(self));

        var (stranger, _) = await Seed.RegisterOwnerAsync(f);
        Assert.Equal(HttpStatusCode.NotFound, (await stranger.PostAsync($"/api/users/{adminId}/mfa/reset", body)).StatusCode);
    }
}
