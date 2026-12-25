using Dentalis.Application.Services;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace Dentalis.Infrastructure.Modules;

public static class QueueModule
{
    public static IServiceCollection AddQueueModule(this IServiceCollection services, IConfiguration cfg)
    {
        services.AddScoped<QueueService>();
        services.AddScoped<PublicQueueService>();
        services.AddScoped<MessageService>();
        // No real channel is connected. Replacing this registration is a deliberate, reviewed change.
        services.AddSingleton<IMessageGateway, DisabledMessageGateway>();
        return services;
    }
}
