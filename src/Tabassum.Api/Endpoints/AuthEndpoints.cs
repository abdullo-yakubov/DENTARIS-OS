using System.Security.Claims;
using Tabassum.Application.Abstractions;
using Tabassum.Application.Organizations;
using Tabassum.Contracts;
using Tabassum.Domain.Security;
using Tabassum.Infrastructure.Identity;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Identity;

namespace Tabassum.Api.Endpoints;

public static class AuthEndpoints
{
    public static void MapAuthEndpoints(this IEndpointRouteBuilder app)
    {
        var setup = app.MapGroup("/api/setup");
        setup.MapGet("/status", (SetupService s, CancellationToken ct) => s.GetStatusAsync(ct));
        setup.MapPost("/organization", async (RegisterOrganizationRequest r, SetupService s, CancellationToken ct) =>
        {
            var id = await s.RegisterOrganizationAsync(r, ct);
            return Results.Created($"/api/clinic", new { organizationId = id });
        }).RequireRateLimiting("auth");

        var auth = app.MapGroup("/api/auth");
        auth.MapGet("/csrf", (HttpContext ctx, IAntiforgery af) => new { token = af.GetAndStoreTokens(ctx).RequestToken });

        auth.MapPost("/login", async (LoginRequest r, UserManager<AppUser> users, SignInManager<AppUser> signIn, IAuditWriter audit, CancellationToken ct) =>
        {
            var invalid = Results.Problem(statusCode: 401, title: "Invalid email or password.");
            if (string.IsNullOrWhiteSpace(r.Email) || string.IsNullOrEmpty(r.Password)) return invalid;
            var user = await users.FindByEmailAsync(r.Email.Trim());
            if (user is null || !user.IsActive) return invalid;
            var result = await signIn.PasswordSignInAsync(user, r.Password, isPersistent: false, lockoutOnFailure: true);
            if (result.RequiresTwoFactor) return Results.Ok(new LoginChallengeDto(true));
            if (!result.Succeeded)
            {
                await audit.RecordAndSaveAsync(user.OrganizationId, user.Id, result.IsLockedOut ? "auth.locked_out" : "auth.login_failed", ct);
                return invalid;
            }
            await audit.RecordAndSaveAsync(user.OrganizationId, user.Id, "auth.login", ct);
            return Results.Ok(await ToDtoAsync(user, users));
        }).RequireRateLimiting("auth");

        auth.MapPost("/logout", async (SignInManager<AppUser> signIn) => { await signIn.SignOutAsync(); return Results.NoContent(); });

        auth.MapGet("/me", (ClaimsPrincipal p) =>
        {
            if (p.Identity?.IsAuthenticated != true) return Results.Problem(statusCode: 401, title: "Not authenticated.");
            var roles = p.FindAll(ClaimTypes.Role).Select(c => c.Value).ToList();
            return Results.Ok(new CurrentUserDto(
                Guid.Parse(p.FindFirstValue(ClaimTypes.NameIdentifier)!), p.FindFirstValue(ClaimTypes.Email) ?? "", p.FindFirstValue("full_name") ?? "",
                Guid.Parse(p.FindFirstValue(TenantClaimsPrincipalFactory.OrganizationClaim)!),
                Guid.TryParse(p.FindFirstValue("clinic_id"), out var c) ? c : null,
                roles, [.. Permissions.ForRoles(roles).Order()]));
        });
    }

    private static async Task<CurrentUserDto> ToDtoAsync(AppUser u, UserManager<AppUser> users)
    {
        var roles = (await users.GetRolesAsync(u)).ToList();
        return new CurrentUserDto(u.Id, u.Email ?? "", u.FullName, u.OrganizationId, u.ClinicId, roles, [.. Permissions.ForRoles(roles).Order()]);
    }
}
