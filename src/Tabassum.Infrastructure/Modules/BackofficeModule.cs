using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace Tabassum.Infrastructure.Modules;

public static class BackofficeModule
{
    /// <summary>The backoffice services are registered with the other application services; nothing extra is needed yet.</summary>
    public static IServiceCollection AddBackofficeModule(this IServiceCollection services, IConfiguration cfg) => services;
}
