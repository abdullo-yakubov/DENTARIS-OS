using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;

namespace Dentalis.SecurityTests;

/// <summary>
/// The real host in the Production environment with a connection string that points nowhere: every check here
/// is decided before the database is needed.
/// </summary>
public sealed class OfflineApi : WebApplicationFactory<Program>
{
    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseSetting(WebHostDefaults.EnvironmentKey, "Production");
        builder.UseSetting("ConnectionStrings:Dentalis", "Host=127.0.0.1;Port=1;Database=none;Timeout=1");
        builder.UseSetting("Database:AutoMigrate", "false");
    }

    public HttpClient Client() => CreateClient(new WebApplicationFactoryClientOptions
    {
        BaseAddress = new Uri("https://localhost"), AllowAutoRedirect = false, HandleCookies = true,
    });
}

public class PipelineTests(OfflineApi api) : IClassFixture<OfflineApi>
{
    /// <summary>Everything reachable without signing in. Adding a line here is a security decision.</summary>
    private static readonly string[] AnonymousAllowList =
    [
        "/api/setup/status", "/api/setup/organization",
        "/api/auth/csrf", "/api/auth/login", "/api/auth/login/2fa", "/api/auth/logout", "/api/auth/me",
    ];

    private static readonly string[] AnonymousPrefixes = ["/api/public/", "/health/"];

    private List<RouteEndpoint> Endpoints()
    {
        using var client = api.Client(); // starts the host
        return api.Services.GetRequiredService<EndpointDataSource>().Endpoints.OfType<RouteEndpoint>()
            .Where(e => e.RoutePattern.RawText is { } raw && !raw.Contains("{*", StringComparison.Ordinal)) // SPA fallback
            .ToList();
    }

    private static string Path(RouteEndpoint e) => "/" + e.RoutePattern.RawText!.Trim('/');

    [Fact]
    public void Every_endpoint_requires_authorization_or_is_on_the_anonymous_allow_list()
    {
        var endpoints = Endpoints();
        Assert.True(endpoints.Count > 50, "Endpoint discovery returned suspiciously little.");
        var open = endpoints
            .Where(e => e.Metadata.GetMetadata<IAllowAnonymous>() is not null || e.Metadata.GetMetadata<IAuthorizeData>() is null)
            .Select(Path)
            .Where(p => !AnonymousAllowList.Contains(p) && !AnonymousPrefixes.Any(x => p.StartsWith(x, StringComparison.Ordinal)))
            .Distinct().ToList();
        Assert.True(open.Count == 0, "Unprotected endpoints: " + string.Join(", ", open));
    }

    [Theory]
    [InlineData("/api/patients")]
    [InlineData("/api/users")]
    [InlineData("/api/audit")]
    public async Task Anonymous_requests_are_rejected(string url)
    {
        using var c = api.Client();
        Assert.Equal(HttpStatusCode.Unauthorized, (await c.GetAsync(url)).StatusCode);
    }

    [Theory]
    [InlineData("POST", "/api/auth/login")]
    [InlineData("POST", "/api/auth/logout")]
    [InlineData("PUT", "/api/anything")]
    [InlineData("PATCH", "/api/anything")]
    [InlineData("DELETE", "/api/anything")]
    public async Task Unsafe_methods_without_a_csrf_token_are_rejected(string method, string url)
    {
        using var c = api.Client();
        using var request = new HttpRequestMessage(new HttpMethod(method), url) { Content = JsonContent.Create(new { email = "a@b.invalid" }) };
        var response = await c.SendAsync(request);
        // Unknown routes may answer 404/405; a route that exists must answer with the CSRF refusal.
        if (response.StatusCode is HttpStatusCode.NotFound or HttpStatusCode.MethodNotAllowed) return;
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Contains("\"csrf\"", await response.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task Security_headers_are_sent()
    {
        using var c = api.Client();
        var r = await c.GetAsync("/api/patients");
        string Header(string name) => r.Headers.TryGetValues(name, out var v) ? string.Join(",", v) : string.Empty;

        Assert.Equal("nosniff", Header("X-Content-Type-Options"));
        Assert.Equal("DENY", Header("X-Frame-Options"));
        Assert.Equal("no-referrer", Header("Referrer-Policy"));
        Assert.Equal("same-origin", Header("Cross-Origin-Opener-Policy"));
        Assert.Contains("camera=()", Header("Permissions-Policy"));
        Assert.Contains("no-store", Header("Cache-Control"));

        var csp = Header("Content-Security-Policy").Split(';', StringSplitOptions.TrimEntries)
            .Select(d => d.Split(' ')).ToDictionary(d => d[0], d => d[1..]);
        Assert.Equal(["'self'"], csp["default-src"]);
        Assert.Equal(["'self'"], csp["connect-src"]);
        Assert.Equal(["'none'"], csp["frame-ancestors"]);
        Assert.Equal(["'none'"], csp["object-src"]);
        Assert.Equal(["'self'"], csp["base-uri"]);
        Assert.DoesNotContain("'unsafe-inline'", csp["script-src"]);
        Assert.DoesNotContain("'unsafe-eval'", csp["script-src"]);
    }

    [Theory]
    [InlineData("Identity.Application")]
    [InlineData("Identity.TwoFactorUserId")]
    public void Sign_in_cookies_are_http_only_strict_and_secure_in_production(string scheme)
    {
        using var client = api.Client();
        var cookie = api.Services.GetRequiredService<IOptionsMonitor<CookieAuthenticationOptions>>().Get(scheme).Cookie;
        Assert.True(cookie.HttpOnly);
        Assert.Equal(Microsoft.AspNetCore.Http.SameSiteMode.Strict, cookie.SameSite);
        Assert.Equal(Microsoft.AspNetCore.Http.CookieSecurePolicy.Always, cookie.SecurePolicy);
    }

    [Fact]
    public void Cookie_scheme_names_match_identity()
    {
        Assert.Equal("Identity.Application", IdentityConstants.ApplicationScheme);
        Assert.Equal("Identity.TwoFactorUserId", IdentityConstants.TwoFactorUserIdScheme);
    }

    [Fact]
    public async Task Antiforgery_cookie_is_http_only_strict_and_secure_in_production()
    {
        using var c = api.Client();
        var r = await c.GetAsync("/api/auth/csrf");
        var cookie = Assert.Single(r.Headers.GetValues("Set-Cookie"), v => v.StartsWith("dentalis.csrf=", StringComparison.Ordinal)).ToLowerInvariant();
        Assert.Contains("httponly", cookie);
        Assert.Contains("samesite=strict", cookie);
        Assert.Contains("secure", cookie);
    }
}
