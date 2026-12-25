using Dentalis.Application.Services;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace Dentalis.Infrastructure.Modules;

public static class SpecialtyModule
{
    public static IServiceCollection AddSpecialtyModule(this IServiceCollection services, IConfiguration cfg)
    {
        services.AddScoped<SpecialtyService>();
        return services;
    }
}
