using Tabassum.Application.Abstractions;
using Tabassum.Contracts;
using Tabassum.Domain.Security;
using Microsoft.EntityFrameworkCore;

namespace Tabassum.Application.Security;

public sealed class UserService(IUserDirectory users, IAppDbContext db, ITenantContext tenant, IAuditWriter audit)
{
    public async Task<IReadOnlyList<UserDto>> ListAsync(CancellationToken ct) =>
        (await users.ListAsync(tenant.RequireOrganization(), ct)).Select(Map).ToList();

    public async Task<UserDto> CreateAsync(CreateUserRequest r, CancellationToken ct)
    {
        new Validator().Required(r.FullName, nameof(r.FullName))
            .Required(r.Email, nameof(r.Email)).Check(r.Email is not null && r.Email.Contains('@'), nameof(r.Email), "Invalid email.")
            .Required(r.Password, nameof(r.Password), 128)
            .Check(RoleNames.All.Contains(r.Role) && r.Role != RoleNames.Owner, nameof(r.Role), "Unsupported role.")
            .ThrowIfInvalid();
        var org = tenant.RequireOrganization();
        var clinic = await db.Clinics.Where(c => c.IsPrimary).Select(c => (Guid?)c.Id).SingleOrDefaultAsync(ct);
        var u = await users.CreateAsync(org, clinic, r.FullName.Trim(), r.Email!.Trim(), r.Password, r.Role, ct);
        await audit.RecordAndSaveAsync(org, tenant.UserId, $"user.created:{r.Role}", ct);
        return Map(u);
    }

    public async Task SetActiveAsync(Guid userId, bool active, CancellationToken ct)
    {
        var org = tenant.RequireOrganization();
        if (!active && userId == tenant.UserId) throw new ConflictException("You cannot deactivate your own account.");
        _ = await users.FindAsync(org, userId, ct) ?? throw new NotFoundException();
        await users.SetActiveAsync(org, userId, active, ct);
        await audit.RecordAndSaveAsync(org, tenant.UserId, active ? "user.activated" : "user.deactivated", ct);
    }

    private static UserDto Map(UserRecord u) => new(u.Id, u.Email, u.FullName, u.Roles, u.IsActive);
}
