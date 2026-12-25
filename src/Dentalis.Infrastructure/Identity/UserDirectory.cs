using Dentalis.Application;
using Dentalis.Application.Abstractions;
using Dentalis.Domain.Organizations;
using Dentalis.Infrastructure.Persistence;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace Dentalis.Infrastructure.Identity;

public sealed class UserDirectory(UserManager<AppUser> users, DentalisDbContext db, TimeProvider clock) : IUserDirectory
{
    public async Task<bool> AnyOrganizationAsync(CancellationToken ct) =>
        await db.Set<Organization>().IgnoreQueryFilters().AnyAsync(ct);

    public async Task<IReadOnlyList<UserRecord>> ListAsync(Guid organizationId, CancellationToken ct)
    {
        var list = await users.Users.AsNoTracking().Where(u => u.OrganizationId == organizationId).OrderBy(u => u.FullName).ToListAsync(ct);
        var result = new List<UserRecord>(list.Count);
        foreach (var u in list) result.Add(await ToRecordAsync(u));
        return result;
    }

    public async Task<UserRecord?> FindAsync(Guid organizationId, Guid userId, CancellationToken ct)
    {
        var u = await users.Users.AsNoTracking().SingleOrDefaultAsync(x => x.Id == userId && x.OrganizationId == organizationId, ct);
        return u is null ? null : await ToRecordAsync(u);
    }

    public async Task<UserRecord> CreateAsync(Guid organizationId, Guid? clinicId, string fullName, string email, string password, string role, CancellationToken ct)
    {
        var user = new AppUser
        {
            OrganizationId = organizationId, ClinicId = clinicId, FullName = fullName,
            UserName = email, Email = email, EmailConfirmed = true, IsActive = true,
            CreatedAt = clock.GetUtcNow(), LockoutEnabled = true,
        };
        var created = await users.CreateAsync(user, password);
        if (!created.Succeeded) throw Fail(created);
        var roleResult = await users.AddToRoleAsync(user, role);
        if (!roleResult.Succeeded) throw Fail(roleResult);
        return await ToRecordAsync(user);
    }

    public async Task SetActiveAsync(Guid organizationId, Guid userId, bool active, CancellationToken ct)
    {
        var u = await users.Users.SingleOrDefaultAsync(x => x.Id == userId && x.OrganizationId == organizationId, ct)
            ?? throw new NotFoundException();
        u.IsActive = active;
        u.LockoutEnd = active ? null : DateTimeOffset.MaxValue;
        var res = await users.UpdateAsync(u);
        if (!res.Succeeded) throw Fail(res);
        // Revoke every existing session of this user.
        await users.UpdateSecurityStampAsync(u);
    }

    public async Task<UserProfileRecord?> FindProfileAsync(Guid organizationId, Guid userId, CancellationToken ct)
    {
        var u = await users.Users.AsNoTracking().SingleOrDefaultAsync(x => x.Id == userId && x.OrganizationId == organizationId, ct);
        return u is null ? null : new UserProfileRecord(await ToRecordAsync(u),
            new ProfileFields(u.JobTitle, u.Specialization, u.Phone, u.Bio, u.Color, u.Language, u.WorkingSince), u.TwoFactorEnabled, u.CreatedAt);
    }

    public async Task UpdateProfileAsync(Guid organizationId, Guid userId, string fullName, ProfileFields fields, CancellationToken ct)
    {
        var u = await users.Users.SingleOrDefaultAsync(x => x.Id == userId && x.OrganizationId == organizationId, ct)
            ?? throw new NotFoundException();
        u.FullName = fullName;
        u.JobTitle = fields.JobTitle; u.Specialization = fields.Specialization; u.Phone = fields.Phone;
        u.Bio = fields.Bio; u.Color = fields.Color; u.Language = fields.Language; u.WorkingSince = fields.WorkingSince;
        var res = await users.UpdateAsync(u);
        if (!res.Succeeded) throw Fail(res);
    }

    private async Task<UserRecord> ToRecordAsync(AppUser u) =>
        new(u.Id, u.Email ?? string.Empty, u.FullName, [.. await users.GetRolesAsync(u)], u.IsActive);

    private static ValidationFailedException Fail(IdentityResult r) =>
        new(r.Errors.GroupBy(e => e.Code.Contains("Password", StringComparison.Ordinal) ? "Password" : e.Code.Contains("Email", StringComparison.Ordinal) || e.Code.Contains("UserName", StringComparison.Ordinal) ? "Email" : "User")
            .ToDictionary(g => g.Key, g => g.Select(e => e.Description).ToArray()));
}
