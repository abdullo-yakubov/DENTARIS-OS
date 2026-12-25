using Tabassum.Api.Security;
using Tabassum.Application.Security;
using Tabassum.Contracts;
using Tabassum.Domain.Security;

namespace Tabassum.Api.Endpoints;

public static class SecurityEndpoints
{
    public static void MapSecurityEndpoints(this IEndpointRouteBuilder app)
    {
        var policy = app.MapGroup("/api/security").RequirePermission(Permissions.ClinicManage);
        policy.MapGet("/mfa-policy", (SecurityPolicyService s, CancellationToken ct) => s.GetPolicyAsync(ct));
        policy.MapPut("/mfa-policy", (MfaPolicyRequest r, SecurityPolicyService s, CancellationToken ct) => s.SetPolicyAsync(r, ct));

        app.MapGet("/api/auth/mfa/requirement", (SecurityPolicyService s, CancellationToken ct) => s.GetRequirementAsync(ct))
            .RequireAuthorization();

        var users = app.MapGroup("/api/users").RequirePermission(Permissions.UsersManage);
        users.MapGet("/mfa", (SecurityPolicyService s, CancellationToken ct) => s.ListUserMfaAsync(ct));
        users.MapPost("/{id:guid}/mfa/reset", async (Guid id, MfaResetRequest r, SecurityPolicyService s, CancellationToken ct) =>
        {
            await s.ResetUserMfaAsync(id, r, ct);
            return Results.NoContent();
        }).RequireRateLimiting("auth");
    }
}
