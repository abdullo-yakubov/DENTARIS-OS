using Tabassum.Application.Reports;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace Tabassum.Infrastructure.Modules;

public static class ReportsModule
{
    public static IServiceCollection AddReportsModule(this IServiceCollection services, IConfiguration cfg)
    {
        services.AddScoped<ReportService>();
        return services;
    }
}
