using System.Security.Claims;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Options;

namespace Tabassum.Infrastructure.Identity;

public sealed class TenantClaimsPrincipalFactory(UserManager<AppUser> um, RoleManager<AppRole> rm, IOptions<IdentityOptions> options)
    : UserClaimsPrincipalFactory<AppUser, AppRole>(um, rm, options)
{
    public const string OrganizationClaim = "org_id";
    public const string FullNameClaim = "full_name";

    protected override async Task<ClaimsIdentity> GenerateClaimsAsync(AppUser user)
    {
        var id = await base.GenerateClaimsAsync(user);
        id.AddClaim(new Claim(OrganizationClaim, user.OrganizationId.ToString()));
        id.AddClaim(new Claim(FullNameClaim, user.FullName));
        if (user.ClinicId is { } c) id.AddClaim(new Claim("clinic_id", c.ToString()));
        return id;
    }
}
