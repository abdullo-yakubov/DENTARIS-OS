using Tabassum.Application.Security;
using Microsoft.AspNetCore.Authorization;

namespace Tabassum.Api.Security;

/// <summary>
/// Server side of the organization MFA policy. After the grace period a person in a required role who has no second
/// factor can reach only sign-in, MFA enrolment and their own profile; every other protected endpoint answers 403.
/// </summary>
public static class MfaPolicyMiddleware
{
    public const string Code = "security.mfa_required";

    public static IApplicationBuilder UseMfaPolicy(this IApplicationBuilder app) => app.Use(async (context, next) =>
    {
        if (IsRestricted(context))
        {
            var service = context.RequestServices.GetRequiredService<SecurityPolicyService>();
            if ((await service.GetRequirementAsync(context.RequestAborted)).Enforced)
            {
                await Results.Problem(
                    statusCode: StatusCodes.Status403Forbidden,
                    title: "Two-factor authentication is required. Set it up to continue.",
                    extensions: new Dictionary<string, object?> { ["code"] = Code }).ExecuteAsync(context);
                return;
            }
        }
        await next(context);
    });

    /// <summary>Deny by default: any endpoint that needs authorization is restricted unless listed here.</summary>
    private static bool IsRestricted(HttpContext context)
    {
        if (context.User.Identity?.IsAuthenticated != true) return false;
        var endpoint = context.GetEndpoint();
        if (endpoint is null || endpoint.Metadata.GetMetadata<IAllowAnonymous>() is not null) return false;
        if (endpoint.Metadata.GetMetadata<IAuthorizeData>() is null) return false;
        return !IsAvailableWithoutMfa(context.Request.Path);
    }

    public static bool IsAvailableWithoutMfa(PathString path) =>
        path.StartsWithSegments("/api/auth")
        || string.Equals(path.Value?.TrimEnd('/'), "/api/profile", StringComparison.OrdinalIgnoreCase);
}
