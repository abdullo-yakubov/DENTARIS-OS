using Tabassum.Infrastructure.Storage;
using Tabassum.Application.Abstractions;
using Tabassum.Application.Ai;
using Tabassum.Application.Clinical;
using Tabassum.Application.Documents;
using Tabassum.Application.Finance;
using Tabassum.Application.Inventory;
using Tabassum.Application.Organizations;
using Tabassum.Application.Patients;
using Tabassum.Application.Reports;
using Tabassum.Application.Scheduling;
using Tabassum.Application.Security;
using Tabassum.Infrastructure.Ai;
using Tabassum.Domain.Security;
using Tabassum.Infrastructure.Identity;
using Tabassum.Infrastructure.Persistence;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace Tabassum.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddTabassumPersistence(this IServiceCollection services, IConfiguration config)
    {
        var cs = config.GetConnectionString("Dentalis")
            ?? throw new InvalidOperationException("ConnectionStrings:Dentalis is not configured.");
        services.AddSingleton(TimeProvider.System);
        services.AddDbContext<TabassumDbContext>(o => o.UseNpgsql(cs, n => n.MigrationsHistoryTable("__ef_migrations")));
        services.AddScoped<IAppDbContext>(sp => sp.GetRequiredService<TabassumDbContext>());

        services.AddIdentityCore<AppUser>(o =>
            {
                o.Password.RequiredLength = 12;
                o.Password.RequireDigit = true;
                o.Password.RequireLowercase = true;
                o.Password.RequireUppercase = true;
                o.Password.RequireNonAlphanumeric = false;
                o.User.RequireUniqueEmail = true;
                o.Lockout.MaxFailedAccessAttempts = 5;
                o.Lockout.DefaultLockoutTimeSpan = TimeSpan.FromMinutes(15);
                o.Lockout.AllowedForNewUsers = true;
                o.SignIn.RequireConfirmedEmail = false;
            })
            .AddRoles<AppRole>()
            .AddEntityFrameworkStores<TabassumDbContext>()
            .AddSignInManager()
            .AddDefaultTokenProviders()
            .AddClaimsPrincipalFactory<TenantClaimsPrincipalFactory>();

        services.AddScoped<IUserDirectory, UserDirectory>();
        services.AddScoped<IAuditWriter, AuditWriter>();
        services.AddScoped<SetupService>();
        services.AddScoped<ClinicService>();
        services.AddScoped<UserService>();
        services.AddScoped<ProfileService>();
        services.AddScoped<PatientService>();
        services.AddScoped<AppointmentService>();
        services.AddScoped<ScheduleService>();
        services.AddScoped<ClinicalService>();
        services.AddScoped<FinanceService>();
        services.AddScoped<AnalyticsService>();
        services.AddScoped<InventoryService>();
        services.AddScoped<StockForecastService>();
        services.AddScoped<TreatmentPlanService>();
        services.AddScoped<FacilityService>();
        services.AddScoped<WaitlistService>();
        services.AddScoped<BookingService>();
        services.AddScoped<PublicBookingService>();
        services.AddScoped<CashService>();
        services.AddScoped<PayrollService>();
        services.AddScoped<OperationsService>();
        services.AddScoped<FileService>();
        services.AddScoped<DocumentService>();
        AddAi(services, config);
        services.AddSingleton<IFileStore>(new LocalFileStore(Path.GetFullPath(config["Storage:Root"] ?? Path.Combine("storage", "files"))));
        return services;
    }

    /// <summary>AI is opt-in (Ai:Enabled=true). When off, only the inert null provider is registered and no HTTP client exists.</summary>
    private static void AddAi(IServiceCollection services, IConfiguration config)
    {
        var options = new AiOptions();
        config.GetSection("Ai").Bind(options);
        services.AddSingleton(options);
        services.AddScoped<AiService>();
        if (!options.Enabled) { services.AddSingleton<IAiProvider, NullAiProvider>(); return; }
        OllamaAiProvider.ValidateEndpoint(options);
        var http = new HttpClient { BaseAddress = new Uri(options.Endpoint), Timeout = TimeSpan.FromSeconds(options.TimeoutSeconds + 5) };
        services.AddSingleton<IAiProvider>(new OllamaAiProvider(http, options));
    }

    /// <summary>Applies migrations and seeds reference data (roles only — never fake business data).</summary>
    public static async Task InitializeDatabaseAsync(IServiceProvider sp, bool migrate, CancellationToken ct = default)
    {
        using var scope = sp.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<TabassumDbContext>();
        if (migrate) await db.Database.MigrateAsync(ct);
        var roles = scope.ServiceProvider.GetRequiredService<RoleManager<AppRole>>();
        foreach (var name in RoleNames.All)
            if (!await roles.RoleExistsAsync(name)) await roles.CreateAsync(new AppRole(name));
    }
}
