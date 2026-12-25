using System.Security.Claims;
using System.Text;
using System.Text.Encodings.Web;
using Tabassum.Application.Abstractions;
using Tabassum.Contracts;
using Tabassum.Infrastructure.Identity;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Options;

namespace Tabassum.Api.Endpoints;

/// <summary>TOTP second factor (RFC 6238) on top of ASP.NET Identity. Secrets and recovery codes are never logged or audited.</summary>
public static class MfaEndpoints
{
    private const string Issuer = "Tabassum Dental OS";

    public static void MapMfaEndpoints(this IEndpointRouteBuilder app)
    {
        var mfa = app.MapGroup("/api/auth/mfa").RequireAuthorization();

        mfa.MapGet("", async (ClaimsPrincipal p, UserManager<AppUser> users) =>
        {
            var u = await users.GetUserAsync(p);
            if (u is null) return Results.Unauthorized();
            return Results.Ok(new MfaStatusDto(u.TwoFactorEnabled, await users.CountRecoveryCodesAsync(u)));
        });

        mfa.MapPost("/setup", async (ClaimsPrincipal p, UserManager<AppUser> users, SignInManager<AppUser> signIn) =>
        {
            var u = await users.GetUserAsync(p);
            if (u is null) return Results.Unauthorized();
            if (u.TwoFactorEnabled) return Results.Problem(statusCode: 409, title: "MFA is already enabled. Disable it first to re-enrol.");
            await users.ResetAuthenticatorKeyAsync(u);
            await signIn.RefreshSignInAsync(u); // the security stamp changed; keep this session alive
            var key = (await users.GetAuthenticatorKeyAsync(u))!;
            var label = UrlEncoder.Default.Encode($"{Issuer}:{u.Email}");
            var uri = $"otpauth://totp/{label}?secret={key}&issuer={UrlEncoder.Default.Encode(Issuer)}&digits=6";
            return Results.Ok(new MfaSetupDto(key, uri));
        });

        mfa.MapPost("/enable", async (MfaCodeRequest r, ClaimsPrincipal p, UserManager<AppUser> users, SignInManager<AppUser> signIn, IOptions<IdentityOptions> opt, IAuditWriter audit, CancellationToken ct) =>
        {
            var u = await users.GetUserAsync(p);
            if (u is null) return Results.Unauthorized();
            if (u.TwoFactorEnabled) return Results.Problem(statusCode: 409, title: "MFA is already enabled.");
            if (string.IsNullOrEmpty(await users.GetAuthenticatorKeyAsync(u))) return Results.Problem(statusCode: 409, title: "Start setup first.");
            if (!await users.VerifyTwoFactorTokenAsync(u, opt.Value.Tokens.AuthenticatorTokenProvider, Clean(r.Code)))
                return Results.Problem(statusCode: 400, title: "Invalid verification code.");
            await users.SetTwoFactorEnabledAsync(u, true);
            var codes = await users.GenerateNewTwoFactorRecoveryCodesAsync(u, 10) ?? [];
            await signIn.RefreshSignInAsync(u);
            await audit.RecordAndSaveAsync(u.OrganizationId, u.Id, "auth.mfa_enabled", ct);
            return Results.Ok(new MfaRecoveryCodesDto([.. codes]));
        });

        mfa.MapPost("/disable", async (MfaDisableRequest r, ClaimsPrincipal p, UserManager<AppUser> users, SignInManager<AppUser> signIn, IOptions<IdentityOptions> opt, IAuditWriter audit, CancellationToken ct) =>
        {
            var u = await users.GetUserAsync(p);
            if (u is null) return Results.Unauthorized();
            if (!u.TwoFactorEnabled) return Results.Problem(statusCode: 409, title: "MFA is not enabled.");
            // re-authentication: password AND a current code (or recovery code) are both required
            var codeOk = await users.VerifyTwoFactorTokenAsync(u, opt.Value.Tokens.AuthenticatorTokenProvider, Clean(r.Code))
                         || (await users.RedeemTwoFactorRecoveryCodeAsync(u, Recovery(r.Code))).Succeeded;
            if (!await users.CheckPasswordAsync(u, r.Password ?? "") || !codeOk)
                return Results.Problem(statusCode: 400, title: "Invalid password or code.");
            await users.SetTwoFactorEnabledAsync(u, false);
            await users.ResetAuthenticatorKeyAsync(u);
            await signIn.RefreshSignInAsync(u);
            await audit.RecordAndSaveAsync(u.OrganizationId, u.Id, "auth.mfa_disabled", ct);
            return Results.NoContent();
        });

        mfa.MapPost("/recovery-codes", async (MfaCodeRequest r, ClaimsPrincipal p, UserManager<AppUser> users, SignInManager<AppUser> signIn, IOptions<IdentityOptions> opt, IAuditWriter audit, CancellationToken ct) =>
        {
            var u = await users.GetUserAsync(p);
            if (u is null) return Results.Unauthorized();
            if (!u.TwoFactorEnabled) return Results.Problem(statusCode: 409, title: "MFA is not enabled.");
            if (!await users.VerifyTwoFactorTokenAsync(u, opt.Value.Tokens.AuthenticatorTokenProvider, Clean(r.Code)))
                return Results.Problem(statusCode: 400, title: "Invalid verification code.");
            var codes = await users.GenerateNewTwoFactorRecoveryCodesAsync(u, 10) ?? [];
            await signIn.RefreshSignInAsync(u);
            await audit.RecordAndSaveAsync(u.OrganizationId, u.Id, "auth.mfa_recovery_regenerated", ct);
            return Results.Ok(new MfaRecoveryCodesDto([.. codes]));
        });

        app.MapPost("/api/auth/login/2fa", async (LoginTwoFactorRequest r, SignInManager<AppUser> signIn, UserManager<AppUser> users, IAuditWriter audit, CancellationToken ct) =>
        {
            var invalid = Results.Problem(statusCode: 401, title: "Invalid verification code.");
            var u = await signIn.GetTwoFactorAuthenticationUserAsync();
            if (u is null) return Results.Problem(statusCode: 401, title: "Sign in with your password first.");
            Microsoft.AspNetCore.Identity.SignInResult result;
            if (!string.IsNullOrWhiteSpace(r.Code)) result = await signIn.TwoFactorAuthenticatorSignInAsync(Clean(r.Code), false, false);
            else if (!string.IsNullOrWhiteSpace(r.RecoveryCode)) result = await signIn.TwoFactorRecoveryCodeSignInAsync(Recovery(r.RecoveryCode));
            else return invalid;
            if (!result.Succeeded)
            {
                await audit.RecordAndSaveAsync(u.OrganizationId, u.Id, result.IsLockedOut ? "auth.locked_out" : "auth.mfa_failed", ct);
                return invalid;
            }
            await audit.RecordAndSaveAsync(u.OrganizationId, u.Id, string.IsNullOrWhiteSpace(r.Code) ? "auth.login_recovery_code" : "auth.login", ct);
            var roles = (await users.GetRolesAsync(u)).ToList();
            return Results.Ok(new CurrentUserDto(u.Id, u.Email ?? "", u.FullName, u.OrganizationId, u.ClinicId, roles, [.. Tabassum.Domain.Security.Permissions.ForRoles(roles).Order()]));
        }).RequireRateLimiting("auth");
    }

    /// <summary>Recovery codes keep their hyphen ("abcde-fghij"); only whitespace is removed.</summary>
    private static string Recovery(string? s) => (s ?? "").Replace(" ", "").Trim();

    private static string Clean(string? s) => new StringBuilder(s ?? "").Replace(" ", "").Replace("-", "").ToString();
}
