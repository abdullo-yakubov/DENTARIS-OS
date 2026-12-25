using Dentalis.Application.Abstractions;
using Dentalis.Application.Services;
using Dentalis.Infrastructure.Identity;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;

namespace Dentalis.Infrastructure.Modules;

public static class SecurityModule
{
    public static IServiceCollection AddSecurityModule(this IServiceCollection services, IConfiguration cfg)
    {
        services.AddScoped<ISecurityDirectory, SecurityDirectory>();
        services.AddScoped<SecurityPolicyService>();
        // The short-lived "password accepted, waiting for the second factor" cookie must be as strict as the session cookie.
        services.AddOptions<CookieAuthenticationOptions>(IdentityConstants.TwoFactorUserIdScheme)
            .PostConfigure<IHostEnvironment>((o, env) =>
            {
                o.Cookie.HttpOnly = true;
                o.Cookie.SameSite = SameSiteMode.Strict;
                o.Cookie.SecurePolicy = env.IsDevelopment() || env.IsEnvironment("Testing")
                    ? CookieSecurePolicy.SameAsRequest
                    : CookieSecurePolicy.Always;
            });
        return services;
    }
}
