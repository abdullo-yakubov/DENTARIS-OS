using System.Security.Claims;
using Dentalis.Domain.Security;
using Microsoft.AspNetCore.Authorization;

namespace Dentalis.Api.Security;

public sealed record PermissionRequirement(string Permission) : IAuthorizationRequirement;

public sealed class PermissionHandler : AuthorizationHandler<PermissionRequirement>
{
    protected override Task HandleRequirementAsync(AuthorizationHandlerContext context, PermissionRequirement requirement)
    {
        var granted = Permissions.ForRoles(context.User.FindAll(ClaimTypes.Role).Select(c => c.Value));
        if (granted.Contains(requirement.Permission)) context.Succeed(requirement);
        return Task.CompletedTask;
    }
}

public static class PermissionExtensions
{
    public static string PolicyName(string permission) => "perm:" + permission;

    public static IServiceCollection AddPermissionPolicies(this IServiceCollection services)
    {
        services.AddSingleton<IAuthorizationHandler, PermissionHandler>();
        services.AddAuthorizationBuilder().SetFallbackPolicy(null);
        services.Configure<AuthorizationOptions>(o =>
        {
            foreach (var p in Permissions.All)
                o.AddPolicy(PolicyName(p), b => b.RequireAuthenticatedUser().AddRequirements(new PermissionRequirement(p)));
        });
        return services;
    }

    public static TBuilder RequirePermission<TBuilder>(this TBuilder builder, string permission) where TBuilder : IEndpointConventionBuilder =>
        builder.RequireAuthorization(PolicyName(permission));
}
