using System.Net;
using System.Security.Cryptography;
using System.Text.Json;

namespace Tabassum.IntegrationTests;

[Collection("api")]
public class MfaTests(TabassumFactory f)
{
    /// <summary>RFC 6238 TOTP (SHA-1, 30 s, 6 digits) — independent of Identity so the test verifies real interoperability.</summary>
    private static string Totp(string base32, int stepOffset = 0)
    {
        const string alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
        var bits = string.Concat(base32.Replace(" ", "").ToUpperInvariant().TrimEnd('=').Select(c => Convert.ToString(alphabet.IndexOf(c), 2).PadLeft(5, '0')));
        var key = Enumerable.Range(0, bits.Length / 8).Select(i => Convert.ToByte(bits.Substring(i * 8, 8), 2)).ToArray();
        var counter = DateTimeOffset.UtcNow.ToUnixTimeSeconds() / 30 + stepOffset;
        var msg = BitConverter.GetBytes(counter); if (BitConverter.IsLittleEndian) Array.Reverse(msg);
        var h = HMACSHA1.HashData(key, msg);
        var o = h[^1] & 0xf;
        var bin = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
        return (bin % 1_000_000).ToString("D6");
    }

    private async Task<(ApiClient Owner, string Email, string Key, string[] Recovery)> EnrolledAsync()
    {
        var (o, email) = await Seed.RegisterOwnerAsync(f);
        var setup = await o.ReadAsync<JsonElement>(await o.PostAsync("/api/auth/mfa/setup"));
        var key = setup.GetProperty("sharedKey").GetString()!;
        Assert.StartsWith("otpauth://totp/", setup.GetProperty("otpAuthUri").GetString());
        var en = await o.ReadAsync<JsonElement>(await o.PostAsync("/api/auth/mfa/enable", new { code = Totp(key) }));
        var codes = en.GetProperty("recoveryCodes").EnumerateArray().Select(x => x.GetString()!).ToArray();
        Assert.Equal(10, codes.Length);
        return (o, email, key, codes);
    }

    [Fact]
    public async Task Enable_requires_a_valid_code()
    {
        var (o, _) = await Seed.RegisterOwnerAsync(f);
        await o.PostAsync("/api/auth/mfa/setup");
        Assert.Equal(HttpStatusCode.BadRequest, (await o.PostAsync("/api/auth/mfa/enable", new { code = "000000" })).StatusCode);
        var st = await o.ReadAsync<JsonElement>(await o.GetAsync("/api/auth/mfa"));
        Assert.False(st.GetProperty("enabled").GetBoolean());
    }

    [Fact]
    public async Task Login_with_mfa_needs_second_factor_and_does_not_issue_session_before_it()
    {
        var (o, email, key, _) = await EnrolledAsync();
        await o.LogoutAsync();

        var login = await o.ReadAsync<JsonElement>(await o.LoginAsync(email, Seed.Password));
        Assert.True(login.GetProperty("requiresTwoFactor").GetBoolean());
        Assert.Equal(HttpStatusCode.Unauthorized, (await o.GetAsync("/api/patients")).StatusCode); // password alone is not a session

        Assert.Equal(HttpStatusCode.Unauthorized, (await o.PostAsync("/api/auth/login/2fa", new { code = "000000" })).StatusCode);
        var ok = await o.PostAsync("/api/auth/login/2fa", new { code = Totp(key) });
        Assert.Equal(HttpStatusCode.OK, ok.StatusCode);
        await o.RefreshCsrfAsync();
        Assert.Equal(HttpStatusCode.OK, (await o.GetAsync("/api/patients")).StatusCode);
    }

    [Fact]
    public async Task Second_factor_endpoint_without_password_step_is_rejected()
    {
        var c = f.NewClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await c.PostAsync("/api/auth/login/2fa", new { code = "123456" })).StatusCode);
    }

    [Fact]
    public async Task Recovery_code_works_once()
    {
        var (o, email, _, codes) = await EnrolledAsync();
        await o.LogoutAsync();
        await o.LoginAsync(email, Seed.Password);
        Assert.Equal(HttpStatusCode.OK, (await o.PostAsync("/api/auth/login/2fa", new { recoveryCode = codes[0] })).StatusCode);

        await o.LogoutAsync();
        await o.LoginAsync(email, Seed.Password);
        Assert.Equal(HttpStatusCode.Unauthorized, (await o.PostAsync("/api/auth/login/2fa", new { recoveryCode = codes[0] })).StatusCode); // reuse blocked
        await o.LoginAsync(email, Seed.Password); // a failed recovery attempt may drop the pending-2FA state: sign in again
        Assert.Equal(HttpStatusCode.OK, (await o.PostAsync("/api/auth/login/2fa", new { recoveryCode = codes[1] })).StatusCode);
    }

    [Fact]
    public async Task Disable_needs_password_and_code_then_login_is_single_factor()
    {
        var (o, email, key, _) = await EnrolledAsync();
        Assert.Equal(HttpStatusCode.BadRequest, (await o.PostAsync("/api/auth/mfa/disable", new { password = "Wrong-Password-1", code = Totp(key) })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await o.PostAsync("/api/auth/mfa/disable", new { password = Seed.Password, code = "000000" })).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await o.PostAsync("/api/auth/mfa/disable", new { password = Seed.Password, code = Totp(key) })).StatusCode);
        await o.LogoutAsync();
        var login = await o.ReadAsync<JsonElement>(await o.LoginAsync(email, Seed.Password));
        Assert.False(login.TryGetProperty("requiresTwoFactor", out _));
    }

    [Fact]
    public async Task Mfa_management_requires_authentication_and_audit_has_no_secrets()
    {
        var anon = f.NewClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await anon.PostAsync("/api/auth/mfa/setup")).StatusCode);

        var (o, _, key, codes) = await EnrolledAsync();
        var audit = await (await o.GetAsync("/api/audit")).Content.ReadAsStringAsync();
        Assert.Contains("auth.mfa_enabled", audit);
        Assert.DoesNotContain(key, audit);
        Assert.DoesNotContain(codes[0], audit);
    }
}
