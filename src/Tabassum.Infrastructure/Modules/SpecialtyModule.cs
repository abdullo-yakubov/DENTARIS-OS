using Tabassum.Application.Clinical;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace Tabassum.Infrastructure.Modules;

public static class SpecialtyModule
{
    public static IServiceCollection AddSpecialtyModule(this IServiceCollection services, IConfiguration cfg)
    {
        services.AddScoped<SpecialtyService>();
        return services;
    }
}
