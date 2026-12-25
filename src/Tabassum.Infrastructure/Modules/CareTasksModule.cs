using Tabassum.Application.Abstractions;
using Tabassum.Application.Inventory;
using Tabassum.Application.Tasks;
using Tabassum.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Tabassum.Infrastructure.Modules;

public static class CareTasksModule
{
    public static IServiceCollection AddCareTasksModule(this IServiceCollection services, IConfiguration cfg)
    {
        services.AddScoped<CareTaskEngine>();
        services.AddScoped<CareTaskService>();
        services.AddScoped<SterilizationLinkService>();
        services.AddSingleton<CareAutomationRunner>();
        if (bool.TryParse(cfg["Automation:Enabled"], out var enabled) && enabled) services.AddHostedService<CareAutomationService>();
        return services;
    }
}

/// <summary>A background scope acts inside exactly one organization and as no person.</summary>
internal sealed class SystemTenantContext(Guid? organizationId) : ITenantContext
{
    public Guid? OrganizationId => organizationId;
    public Guid? UserId => null;
    public string? IpAddress => null;
}

/// <summary>
/// One pass of the rules over every organization. Each organization gets its own database context bound to it, so the
/// ordinary tenant filters and write guards apply. Logs carry identifiers, counts and exception types only.
/// </summary>
public sealed class CareAutomationRunner(IServiceScopeFactory scopes, TimeProvider clock, ILogger<CareAutomationRunner> logger)
{
    /// <summary>Returns the number of organizations processed, or -1 when another instance is already running.</summary>
    public async Task<int> RunOnceAsync(CancellationToken ct)
    {
        using var scope = scopes.CreateScope();
        var options = scope.ServiceProvider.GetRequiredService<DbContextOptions<TabassumDbContext>>();
        await using var root = new TabassumDbContext(options, new SystemTenantContext(null), clock);

        // The lock belongs to the connection, so it is kept open for the whole pass.
        await root.Database.OpenConnectionAsync(ct);
        var locked = (await root.Database
            .SqlQuery<bool>($"SELECT pg_try_advisory_lock(hashtextextended('care-tasks:runner', 0)) AS \"Value\"")
            .ToListAsync(ct)).Single();
        if (!locked) return -1;
        try
        {
            // The only cross-tenant read: organization identifiers.
            var organizations = await root.Organizations.IgnoreQueryFilters().Select(o => o.Id).ToListAsync(ct);
            var done = 0;
            foreach (var id in organizations)
            {
                try
                {
                    await using var db = new TabassumDbContext(options, new SystemTenantContext(id), clock);
                    var rows = await new CareTaskEngine(db, clock).RunAsync(id, ct);
                    logger.LogInformation("Care tasks for organization {OrganizationId}: {Created} created, {Resolved} resolved",
                        id, rows.Sum(r => r.Created), rows.Sum(r => r.Resolved));
                    done++;
                }
                catch (Exception e) when (!ct.IsCancellationRequested)
                {
                    // Exception messages may quote row values; only the type is logged.
                    logger.LogError("Care task run failed for organization {OrganizationId}: {Error}", id, e.GetType().Name);
                }
            }
            return done;
        }
        finally
        {
            await root.Database.ExecuteSqlRawAsync("SELECT pg_advisory_unlock(hashtextextended('care-tasks:runner', 0))", CancellationToken.None);
        }
    }
}

public sealed class CareAutomationService(CareAutomationRunner runner, TimeProvider clock, ILogger<CareAutomationService> logger) : BackgroundService
{
    private static readonly TimeSpan Interval = TimeSpan.FromHours(1);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try
        {
            // Let the application finish starting (and migrating) before the first pass.
            await Task.Delay(TimeSpan.FromMinutes(1), clock, stoppingToken);
            using var timer = new PeriodicTimer(Interval, clock);
            do
            {
                try
                {
                    await runner.RunOnceAsync(stoppingToken);
                }
                catch (Exception e) when (!stoppingToken.IsCancellationRequested)
                {
                    logger.LogError("Care task pass failed: {Error}", e.GetType().Name);
                }
            }
            while (await timer.WaitForNextTickAsync(stoppingToken));
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            // Normal shutdown.
        }
    }
}
