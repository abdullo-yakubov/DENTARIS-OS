using Dentalis.Application.Abstractions;
using Dentalis.Contracts;
using Dentalis.Domain.Security;
using Microsoft.EntityFrameworkCore;

namespace Dentalis.Application.Services;

/// <summary>MFA requirement of an organization and the administrator reset of another person's second factor.</summary>
public sealed class SecurityPolicyService(
    IAppDbContext db, ISecurityDirectory directory, ITenantContext tenant, TimeProvider clock)
{
    private const int DefaultGracePeriodDays = 14;
    private const int MaxReason = 500;

    public async Task<MfaPolicyDto> GetPolicyAsync(CancellationToken ct)
    {
        var org = tenant.RequireOrganization();
        var policy = await db.MfaPolicies.AsNoTracking().SingleOrDefaultAsync(ct);
        var people = await directory.ListActiveAsync(org, ct);
        return ToDto(policy, people);
    }

    public async Task<MfaPolicyDto> SetPolicyAsync(MfaPolicyRequest r, CancellationToken ct)
    {
        var org = tenant.RequireOrganization();
        new Validator()
            .Check(r.RequiredRoles is not null && r.RequiredRoles.All(x => RoleNames.All.Contains(x)), nameof(r.RequiredRoles), "Unknown role.")
            .Check(r.GracePeriodDays is >= 0 and <= MfaPolicy.MaxGracePeriodDays, nameof(r.GracePeriodDays), $"Must be between 0 and {MfaPolicy.MaxGracePeriodDays}.")
            .ThrowIfInvalid();

        var policy = await db.MfaPolicies.SingleOrDefaultAsync(ct);
        if (policy is null)
        {
            policy = new MfaPolicy { OrganizationId = org };
            db.MfaPolicies.Add(policy);
        }
        policy.Apply(r.RequiredRoles!, r.GracePeriodDays, clock.GetUtcNow());
        var roles = string.Join(',', policy.RequiredSince().Keys);
        Audit("security.mfa_policy_changed", "MfaPolicy", policy.Id,
            $"roles={(roles.Length == 0 ? "none" : roles)}; graceDays={policy.GracePeriodDays}");
        await db.SaveChangesAsync(ct);
        return ToDto(policy, await directory.ListActiveAsync(org, ct));
    }

    /// <summary>Read from the database on every call: nothing about MFA is trusted from the session cookie.</summary>
    public async Task<MfaRequirementDto> GetRequirementAsync(CancellationToken ct)
    {
        var none = new MfaRequirementDto(false, false, false, null);
        if (tenant.OrganizationId is not { } org || tenant.UserId is not { } userId) return none;
        var policy = await db.MfaPolicies.AsNoTracking().SingleOrDefaultAsync(ct);
        if (policy is null || policy.Requirements.Length == 0) return none;
        var me = await directory.FindAsync(org, userId, ct);
        if (me is null) return none;
        return Evaluate(policy, me, clock.GetUtcNow());
    }

    public static MfaRequirementDto Evaluate(MfaPolicy policy, SecurityUser user, DateTimeOffset now)
    {
        var deadline = policy.DeadlineFor(user.Roles, user.CreatedAt);
        var required = deadline is not null;
        return new MfaRequirementDto(required, user.MfaEnabled, required && !user.MfaEnabled && now >= deadline, deadline);
    }

    public async Task<IReadOnlyList<UserMfaDto>> ListUserMfaAsync(CancellationToken ct) =>
        (await directory.ListActiveAsync(tenant.RequireOrganization(), ct)).Select(u => new UserMfaDto(u.Id, u.MfaEnabled)).ToList();

    public async Task ResetUserMfaAsync(Guid userId, MfaResetRequest r, CancellationToken ct)
    {
        var org = tenant.RequireOrganization();
        var actorId = tenant.UserId ?? throw new ForbiddenException("No user in context.");
        new Validator()
            .Required(r.Password, nameof(r.Password), 128)
            .Required(r.Reason, nameof(r.Reason), MaxReason)
            .ThrowIfInvalid();

        if (userId == actorId) throw new ConflictException("Use the security page to manage your own second factor.", "security.mfa_reset_self");
        var actor = await directory.FindAsync(org, actorId, ct) ?? throw new ForbiddenException("Unknown account.");
        var target = await directory.FindAsync(org, userId, ct) ?? throw new NotFoundException();
        if (target.Roles.Contains(RoleNames.Owner) && !actor.Roles.Contains(RoleNames.Owner))
            throw new ForbiddenException("Only an owner can reset an owner's second factor.");

        // Outside the transaction on purpose: a failed attempt must stay counted.
        if (!await directory.VerifyPasswordAsync(org, actorId, r.Password, ct))
            throw new ConflictException("The password is not correct.", "security.password_invalid");
        if (!target.MfaEnabled) throw new ConflictException("This account has no second factor.", "security.mfa_not_enabled");

        await using var tx = await db.BeginTransactionAsync(ct);
        await directory.ResetMfaAsync(org, userId, ct);
        Audit("user.mfa_reset", "User", userId, r.Reason.Trim());
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
    }

    private MfaPolicyDto ToDto(MfaPolicy? policy, IReadOnlyList<SecurityUser> people)
    {
        var required = policy?.RequiredSince().Keys.ToList() ?? [];
        var callerHasMfa = people.Any(u => u.Id == tenant.UserId && u.MfaEnabled);
        var without = people.Count(u => !u.MfaEnabled && u.Roles.Any(required.Contains));
        return new MfaPolicyDto(required, policy?.GracePeriodDays ?? DefaultGracePeriodDays, [.. RoleNames.All], callerHasMfa, without);
    }

    private void Audit(string action, string entityType, Guid entityId, string reason) => db.AuditEntries.Add(new AuditEntry
    {
        OrganizationId = tenant.RequireOrganization(), UserId = tenant.UserId, Action = action, EntityType = entityType,
        EntityId = entityId.ToString(), IpAddress = tenant.IpAddress, OccurredAt = clock.GetUtcNow(), Reason = reason,
    });
}
