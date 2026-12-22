using Dentalis.Domain.Common;

namespace Dentalis.Domain.Security;

/// <summary>Append-only audit record. Must never contain medical data, passwords or tokens.</summary>
public sealed class AuditEntry : Entity, ITenantOwned
{
    public Guid OrganizationId { get; set; }
    public Guid? UserId { get; set; }
    public required string Action { get; set; }
    public string? EntityType { get; set; }
    public string? EntityId { get; set; }
    public string? IpAddress { get; set; }
    public DateTimeOffset OccurredAt { get; set; }
}
