using Dentalis.Application.Services;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace Dentalis.Infrastructure.Modules;

public static class ReportsModule
{
    public static IServiceCollection AddReportsModule(this IServiceCollection services, IConfiguration cfg)
    {
        services.AddScoped<ReportService>();
        return services;
    }
}
