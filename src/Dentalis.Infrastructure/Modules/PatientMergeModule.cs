using Dentalis.Application.Abstractions;
using Dentalis.Application.Patients;
using Dentalis.Application.Services;
using Dentalis.Infrastructure.Persistence;
using Dentalis.Infrastructure.Storage;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Dentalis.Infrastructure.Modules;

public static class PatientMergeModule
{
    /// <summary>Must be registered after the persistence services: it replaces the file store with the encrypting one.</summary>
    public static IServiceCollection AddPatientMergeModule(this IServiceCollection services, IConfiguration cfg)
    {
        services.AddScoped<IPatientRowStore, PatientRowStore>();
        services.AddScoped<PatientMergeService>();
        services.AddSingleton<IFileScanner, NotConfiguredFileScanner>();

        // Invalid key configuration stops the start-up; a silent fall back to plaintext would be worse.
        var keys = FileKeyRing.Create(cfg["Storage:Encryption:ActiveKeyId"],
            cfg.GetSection("Storage:Encryption:Keys").GetChildren().Select(c => new KeyValuePair<string, string?>(c.Key, c.Value)));
        var root = Path.GetFullPath(cfg["Storage:Root"] ?? Path.Combine("storage", "files"));
        services.AddSingleton(keys);
        services.AddSingleton<IFileStore>(new LocalFileStore(root, keys));
        services.AddHostedService<FileEncryptionNotice>();
        return services;
    }
}

internal sealed class FileEncryptionNotice(FileKeyRing keys, IHostEnvironment environment, ILogger<FileEncryptionNotice> logger) : IHostedService
{
    public Task StartAsync(CancellationToken cancellationToken)
    {
        if (keys.IsEnabled) return Task.CompletedTask;
        var level = environment.IsDevelopment() || environment.IsEnvironment("Testing") ? LogLevel.Warning : LogLevel.Error;
        logger.Log(level, "Patient files are stored WITHOUT encryption at rest: set Storage:Encryption:ActiveKeyId and Storage:Encryption:Keys.");
        return Task.CompletedTask;
    }

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;
}
