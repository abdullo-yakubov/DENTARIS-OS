using System.Text.Json.Serialization;
using System.Threading.RateLimiting;
using Dentalis.Api.Endpoints;
using Dentalis.Api.Security;
using Dentalis.Application.Abstractions;
using Dentalis.Infrastructure;
using Dentalis.Infrastructure.Identity;
using Dentalis.Infrastructure.Modules;
using Dentalis.Infrastructure.Persistence;
using Microsoft.AspNetCore.Diagnostics.HealthChecks;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Diagnostics.HealthChecks;
using Serilog;

var builder = WebApplication.CreateBuilder(args);
builder.Host.UseSerilog((ctx, lc) => lc.ReadFrom.Configuration(ctx.Configuration).Enrich.FromLogContext().WriteTo.Console());

var cfg = builder.Configuration;
builder.Services.AddHttpContextAccessor();
builder.Services.AddScoped<ClaimsTenantContext>();
builder.Services.AddScoped<ITenantContext>(sp => sp.GetRequiredService<ClaimsTenantContext>());
builder.Services.AddScoped<IPublicTenantScope>(sp => sp.GetRequiredService<ClaimsTenantContext>());
builder.Services.AddDentalisPersistence(cfg);
builder.Services.AddSpecialtyModule(cfg).AddQueueModule(cfg).AddReportsModule(cfg).AddSecurityModule(cfg).AddBackofficeModule(cfg).AddCareTasksModule(cfg);
builder.Services.AddPatientMergeModule(cfg);   // after persistence: its encrypting IFileStore must be the last registration
builder.Services.Configure<SetupOptions>(cfg.GetSection("Setup"));
builder.Services.ConfigureHttpJsonOptions(o => o.SerializerOptions.Converters.Add(new JsonStringEnumConverter()));
builder.Services.AddProblemDetails();
builder.Services.AddExceptionHandler<ApiExceptionHandler>();
builder.Services.AddOpenApi();

var secureCookies = !builder.Environment.IsDevelopment() && !builder.Environment.IsEnvironment("Testing");
builder.Services.AddAuthentication(IdentityConstants.ApplicationScheme).AddIdentityCookies();
builder.Services.ConfigureApplicationCookie(o =>
{
    o.Cookie.Name = "dentalis.session";
    o.Cookie.HttpOnly = true;
    o.Cookie.SameSite = SameSiteMode.Strict;
    o.Cookie.SecurePolicy = secureCookies ? CookieSecurePolicy.Always : CookieSecurePolicy.SameAsRequest;
    o.ExpireTimeSpan = TimeSpan.FromHours(cfg.GetValue("Security:SessionHours", 10));
    o.SlidingExpiration = true;
    o.Events.OnRedirectToLogin = c => { c.Response.StatusCode = 401; return Task.CompletedTask; };
    o.Events.OnRedirectToAccessDenied = c => { c.Response.StatusCode = 403; return Task.CompletedTask; };
});
builder.Services.Configure<SecurityStampValidatorOptions>(o =>
    o.ValidationInterval = TimeSpan.FromSeconds(cfg.GetValue("Security:SessionValidationSeconds", 30)));
builder.Services.AddAntiforgery(o =>
{
    o.HeaderName = "X-CSRF-TOKEN";
    o.Cookie.Name = "dentalis.csrf";
    o.Cookie.HttpOnly = true;
    o.Cookie.SameSite = SameSiteMode.Strict;
    o.Cookie.SecurePolicy = secureCookies ? CookieSecurePolicy.Always : CookieSecurePolicy.SameAsRequest;
});
builder.Services.AddPermissionPolicies();

builder.Services.AddRateLimiter(o =>
{
    o.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    var authLimit = cfg.GetValue("Security:AuthPermitPerMinute", 10);
    o.AddPolicy("auth", ctx => RateLimitPartition.GetFixedWindowLimiter(
        ctx.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = authLimit, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
    foreach (var (name, key, fallback) in new[] { ("public-read", "Security:PublicReadPermitPerMinute", 60), ("public-write", "Security:PublicWritePermitPerMinute", 5) })
    {
        var limit = cfg.GetValue(key, fallback);
        o.AddPolicy(name, ctx => RateLimitPartition.GetFixedWindowLimiter(
            ctx.Connection.RemoteIpAddress?.ToString() ?? "unknown",
            _ => new FixedWindowRateLimiterOptions { PermitLimit = limit, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
    }
    var apiLimit = cfg.GetValue("Security:ApiPermitPerMinute", 1200);
    o.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, string>(ctx => RateLimitPartition.GetFixedWindowLimiter(
        ctx.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = apiLimit, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
});

builder.Services.AddHealthChecks().AddCheck<DatabaseHealthCheck>("database", tags: ["ready"]);

var app = builder.Build();

if (cfg.GetValue("Database:AutoMigrate", false) || app.Environment.IsEnvironment("Testing"))
    await DependencyInjection.InitializeDatabaseAsync(app.Services, migrate: true);

// Behind the bundled reverse proxy only (never enable when the API port is directly reachable): real client IP for rate limiting, https scheme.
if (cfg.GetValue("Hosting:TrustForwardedHeaders", false))
{
    var fh = new Microsoft.AspNetCore.Builder.ForwardedHeadersOptions { ForwardedHeaders = Microsoft.AspNetCore.HttpOverrides.ForwardedHeaders.XForwardedFor | Microsoft.AspNetCore.HttpOverrides.ForwardedHeaders.XForwardedProto, ForwardLimit = 1 };
    fh.KnownIPNetworks.Clear(); fh.KnownProxies.Clear();
    app.UseForwardedHeaders(fh);
}

app.UseExceptionHandler();
app.UseSecurityHeaders();
if (secureCookies) app.UseHsts();
app.UseSerilogRequestLogging(o => o.GetMessageTemplateProperties = RequestLogRedaction.Properties);
app.UseStaticFiles();
app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();
app.UseMfaPolicy();
app.UseApiCsrf();

if (app.Environment.IsDevelopment()) app.MapOpenApi();
app.MapHealthChecks("/health/live", new HealthCheckOptions { Predicate = _ => false });
app.MapHealthChecks("/health/ready", new HealthCheckOptions { Predicate = r => r.Tags.Contains("ready") });
app.MapAuthEndpoints();
app.MapMfaEndpoints();
app.MapBusinessEndpoints();
app.MapProfileEndpoints();
app.MapScheduleEndpoints();
app.MapForecastEndpoints();
app.MapPayrollEndpoints();
app.MapBookingEndpoints();
app.MapDocumentEndpoints();
app.MapSpecialtyEndpoints();
app.MapQueueEndpoints();
app.MapMessageEndpoints();
app.MapReportsEndpoints();
app.MapPatientMergeEndpoints();
app.MapSecurityEndpoints();
app.MapCareTasksEndpoints();

// Single-container distribution: the built SPA lives in wwwroot. Absent in development (Vite serves it).
if (File.Exists(Path.Combine(app.Environment.WebRootPath ?? "", "index.html")))
{
    app.MapFallbackToFile("/", "index.html");   // the regex constraint below rejects an empty path
    app.MapFallbackToFile("{*path:nonfile:regex(^(?!api/|health/).*$)}", "index.html");   // nonfile: otherwise the route wins over UseStaticFiles and assets come back as HTML; unknown /api and /health paths stay 404
}

app.Run();

public sealed class DatabaseHealthCheck(IServiceScopeFactory scopes) : IHealthCheck
{
    public async Task<HealthCheckResult> CheckHealthAsync(HealthCheckContext context, CancellationToken ct = default)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<DentalisDbContext>();
        return await db.Database.CanConnectAsync(ct) ? HealthCheckResult.Healthy() : HealthCheckResult.Unhealthy("database unreachable");
    }
}

public partial class Program;
