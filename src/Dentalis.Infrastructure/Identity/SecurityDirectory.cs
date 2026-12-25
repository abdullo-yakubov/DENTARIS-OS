using Dentalis.Application;
using Dentalis.Application.Abstractions;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace Dentalis.Infrastructure.Identity;

public sealed class SecurityDirectory(UserManager<AppUser> users) : ISecurityDirectory
{
    public async Task<SecurityUser?> FindAsync(Guid organizationId, Guid userId, CancellationToken ct)
    {
        var u = await users.Users.AsNoTracking().SingleOrDefaultAsync(x => x.Id == userId && x.OrganizationId == organizationId, ct);
        return u is null ? null : await ToSecurityUserAsync(u);
    }

    public async Task<IReadOnlyList<SecurityUser>> ListActiveAsync(Guid organizationId, CancellationToken ct)
    {
        var list = await users.Users.AsNoTracking().Where(u => u.OrganizationId == organizationId && u.IsActive).ToListAsync(ct);
        var result = new List<SecurityUser>(list.Count);
        foreach (var u in list) result.Add(await ToSecurityUserAsync(u));
        return result;
    }

    public async Task<bool> VerifyPasswordAsync(Guid organizationId, Guid userId, string password, CancellationToken ct)
    {
        var u = await RequireAsync(organizationId, userId, ct);
        if (await users.IsLockedOutAsync(u)) return false;
        if (await users.CheckPasswordAsync(u, password))
        {
            await users.ResetAccessFailedCountAsync(u);
            return true;
        }
        await users.AccessFailedAsync(u);
        return false;
    }

    public async Task ResetMfaAsync(Guid organizationId, Guid userId, CancellationToken ct)
    {
        var u = await RequireAsync(organizationId, userId, ct);
        Ensure(await users.SetTwoFactorEnabledAsync(u, false));
        Ensure(await users.ResetAuthenticatorKeyAsync(u));
        await users.GenerateNewTwoFactorRecoveryCodesAsync(u, 0);
        // Every existing session of the person ends at its next revalidation.
        Ensure(await users.UpdateSecurityStampAsync(u));
    }

    private async Task<AppUser> RequireAsync(Guid organizationId, Guid userId, CancellationToken ct) =>
        await users.Users.SingleOrDefaultAsync(x => x.Id == userId && x.OrganizationId == organizationId, ct)
            ?? throw new NotFoundException();

    private async Task<SecurityUser> ToSecurityUserAsync(AppUser u) =>
        new(u.Id, [.. await users.GetRolesAsync(u)], u.TwoFactorEnabled, u.CreatedAt);

    private static void Ensure(IdentityResult result)
    {
        if (!result.Succeeded) throw new ConflictException("The account could not be updated.", "security.account_update_failed");
    }
}
