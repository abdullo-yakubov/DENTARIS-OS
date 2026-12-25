using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Testcontainers.PostgreSql;

namespace Tabassum.IntegrationTests;

/// <summary>Real PostgreSQL (Testcontainers) + the real ASP.NET Core pipeline. No mocks.</summary>
public sealed class TabassumFactory : WebApplicationFactory<Program>, IAsyncLifetime
{
    private readonly PostgreSqlContainer _pg = new PostgreSqlBuilder("postgres:17-alpine").WithDatabase("dentalis_test").Build();
    private readonly Dictionary<string, string> _settings;
    public static readonly string StorageRoot = Path.Combine(Path.GetTempPath(), "tabassum-test-files-" + Guid.NewGuid().ToString("N"));

    public TabassumFactory() : this(new()) { }
    internal TabassumFactory(Dictionary<string, string> overrides) => _settings = overrides;

    async Task IAsyncLifetime.InitializeAsync()
    {
        await _pg.StartAsync();
        var env = new Dictionary<string, string>
        {
            ["ConnectionStrings__Dentalis"] = _pg.GetConnectionString(),
            ["Setup__AllowMultipleOrganizations"] = "true",
            ["Security__AuthPermitPerMinute"] = "100000",
            ["Security__ApiPermitPerMinute"] = "1000000",
            ["Security__PublicReadPermitPerMinute"] = "100000",
            ["Security__PublicWritePermitPerMinute"] = "100000",
            ["Security__SessionValidationSeconds"] = "0",
            ["Storage__Root"] = StorageRoot,
        };
        foreach (var kv in _settings) env[kv.Key] = kv.Value;
        foreach (var kv in env) Environment.SetEnvironmentVariable(kv.Key, kv.Value);
        _ = Server; // build the host while the environment variables are set
    }

    protected override void ConfigureWebHost(Microsoft.AspNetCore.Hosting.IWebHostBuilder builder) => Microsoft.AspNetCore.Hosting.HostingAbstractionsWebHostBuilderExtensions.UseEnvironment(builder, "Testing");

    async Task IAsyncLifetime.DisposeAsync() { await base.DisposeAsync(); await _pg.DisposeAsync(); }

    public ApiClient NewClient() => new(CreateClient(new WebApplicationFactoryClientOptions { HandleCookies = true, AllowAutoRedirect = false }));
}

/// <summary>HTTP helper that mimics the SPA: fetches a CSRF token and sends it with every state-changing call.</summary>
public sealed class ApiClient(HttpClient http)
{
    public HttpClient Http => http;
    private string? _csrf;

    public async Task RefreshCsrfAsync()
    {
        var r = await http.GetFromJsonAsync<Dictionary<string, string>>("/api/auth/csrf");
        _csrf = r!["token"];
    }

    public async Task<HttpResponseMessage> SendAsync(HttpMethod method, string url, object? body = null, bool csrf = true)
    {
        if (csrf && method != HttpMethod.Get && _csrf is null) await RefreshCsrfAsync();
        var req = new HttpRequestMessage(method, url);
        if (body is not null) req.Content = JsonContent.Create(body);
        if (csrf && _csrf is not null && method != HttpMethod.Get) req.Headers.Add("X-CSRF-TOKEN", _csrf);
        return await http.SendAsync(req);
    }

    public Task<HttpResponseMessage> GetAsync(string url) => SendAsync(HttpMethod.Get, url);
    public Task<HttpResponseMessage> PostAsync(string url, object? body = null) => SendAsync(HttpMethod.Post, url, body ?? new { });
    public Task<HttpResponseMessage> PutAsync(string url, object body) => SendAsync(HttpMethod.Put, url, body);

    /// <summary>Raw-body upload (the SPA sends the file as the request body and the name in X-File-Name).</summary>
    public async Task<HttpResponseMessage> UploadAsync(string url, byte[] bytes, string fileName)
    {
        if (_csrf is null) await RefreshCsrfAsync();
        var req = new HttpRequestMessage(HttpMethod.Post, url) { Content = new ByteArrayContent(bytes) };
        req.Content.Headers.ContentType = new("application/octet-stream");
        req.Headers.Add("X-File-Name", Uri.EscapeDataString(fileName));
        req.Headers.Add("X-CSRF-TOKEN", _csrf);
        return await http.SendAsync(req);
    }

    public async Task<T> ReadAsync<T>(HttpResponseMessage r)
    {
        Assert.True(r.IsSuccessStatusCode, $"Expected success but got {(int)r.StatusCode}: {await r.Content.ReadAsStringAsync()}");
        return (await r.Content.ReadFromJsonAsync<T>(Json))!;
    }

    public static readonly System.Text.Json.JsonSerializerOptions Json = new(System.Text.Json.JsonSerializerDefaults.Web);

    public async Task<HttpResponseMessage> LoginAsync(string email, string password)
    {
        await RefreshCsrfAsync();
        var r = await PostAsync("/api/auth/login", new { email, password });
        if (r.IsSuccessStatusCode) await RefreshCsrfAsync(); // the token is bound to the (new) identity
        return r;
    }

    public async Task<HttpResponseMessage> LogoutAsync()
    {
        var r = await PostAsync("/api/auth/logout");
        await RefreshCsrfAsync();
        return r;
    }
}

public static class Seed
{
    public const string Password = "Correct-Horse-9";

    /// <summary>UTC slot on a future day (explicit offset, independent of the machine time zone).</summary>
    public static DateTimeOffset Slot(int daysAhead, int hourUtc) => new(DateTime.UtcNow.Date.AddDays(daysAhead).AddHours(hourUtc), TimeSpan.Zero);

    public static async Task<(ApiClient Client, string Email)> RegisterOwnerAsync(TabassumFactory f, string? tag = null)
    {
        tag ??= Guid.NewGuid().ToString("N")[..8];
        var c = f.NewClient();
        await c.RefreshCsrfAsync();
        var email = $"owner-{tag}@example.test";
        var r = await c.PostAsync("/api/setup/organization", new
        {
            organizationName = $"Org {tag}", clinicName = $"Clinic {tag}", adminFullName = "Test Owner", adminEmail = email, adminPassword = Password,
        });
        Assert.Equal(HttpStatusCode.Created, r.StatusCode);
        var login = await c.LoginAsync(email, Password);
        Assert.Equal(HttpStatusCode.OK, login.StatusCode);
        return (c, email);
    }

    public static async Task<(Guid Id, string Email)> CreateUserAsync(ApiClient owner, string role, string? tag = null)
    {
        tag ??= Guid.NewGuid().ToString("N")[..8];
        var email = $"{role.ToLowerInvariant()}-{tag}@example.test";
        var r = await owner.PostAsync("/api/users", new { fullName = $"{role} {tag}", email, password = Password, role });
        var dto = await owner.ReadAsync<Dictionary<string, System.Text.Json.JsonElement>>(r);
        return (dto["id"].GetGuid(), email);
    }

    public static async Task<Guid> CreatePatientAsync(ApiClient c, string last = "Rahimov", string first = "Farrukh", string? phone = null)
    {
        var r = await c.PostAsync("/api/patients", new { lastName = last, firstName = first, phone, birthDate = "1990-05-17", sex = "Male" });
        var dto = await c.ReadAsync<System.Text.Json.JsonElement>(r);
        return dto.GetProperty("patient").GetProperty("id").GetGuid();
    }
}

[CollectionDefinition("api", DisableParallelization = true)]
public sealed class ApiCollection : ICollectionFixture<TabassumFactory>;
