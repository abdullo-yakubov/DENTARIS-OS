using Dentalis.Application.Abstractions;
using Dentalis.Domain.Security;

namespace Dentalis.Application.Services;

public sealed class AuditWriter(IAppDbContext db, ITenantContext tenant, TimeProvider clock) : IAuditWriter
{
    public void Record(string action, string? entityType = null, string? entityId = null) =>
        db.AuditEntries.Add(new AuditEntry
        {
            OrganizationId = tenant.RequireOrganization(),
            UserId = tenant.UserId,
            Action = action,
            EntityType = entityType,
            EntityId = entityId,
            IpAddress = tenant.IpAddress,
            OccurredAt = clock.GetUtcNow(),
        });

    public async Task RecordAndSaveAsync(Guid organizationId, Guid? userId, string action, CancellationToken ct = default)
    {
        db.AuditEntries.Add(new AuditEntry
        {
            OrganizationId = organizationId, UserId = userId, Action = action,
            IpAddress = tenant.IpAddress, OccurredAt = clock.GetUtcNow(),
        });
        await db.SaveChangesAsync(ct);
    }
}
