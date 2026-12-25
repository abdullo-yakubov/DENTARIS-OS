using Tabassum.Domain.Security;
using Microsoft.EntityFrameworkCore;

namespace Tabassum.Application.Abstractions;

public partial interface IAppDbContext
{
    DbSet<MfaPolicy> MfaPolicies { get; }
}

public sealed record SecurityUser(Guid Id, IReadOnlyList<string> Roles, bool MfaEnabled, DateTimeOffset CreatedAt);

/// <summary>Account facts and account-security operations, always scoped to one organization.</summary>
public interface ISecurityDirectory
{
    Task<SecurityUser?> FindAsync(Guid organizationId, Guid userId, CancellationToken ct);
    Task<IReadOnlyList<SecurityUser>> ListActiveAsync(Guid organizationId, CancellationToken ct);
    /// <summary>Re-authentication of the acting person. A wrong password counts towards the account lockout.</summary>
    Task<bool> VerifyPasswordAsync(Guid organizationId, Guid userId, string password, CancellationToken ct);
    /// <summary>Turns MFA off, discards the authenticator key and recovery codes and ends the person's sessions.</summary>
    Task ResetMfaAsync(Guid organizationId, Guid userId, CancellationToken ct);
}
