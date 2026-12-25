using Tabassum.Domain.Common;

namespace Tabassum.Domain.Security;

/// <summary>
/// Append-only audit record. Must never contain medical data, passwords or tokens.
/// PostgreSQL rejects UPDATE, DELETE and TRUNCATE on the table (see <c>SecuritySql</c>).
/// </summary>
public sealed class AuditEntry : Entity, ITenantOwned
{
    public Guid OrganizationId { get; set; }
    public Guid? UserId { get; set; }
    public required string Action { get; set; }
    public string? EntityType { get; set; }
    public string? EntityId { get; set; }
    public string? IpAddress { get; set; }
    public DateTimeOffset OccurredAt { get; set; }
    /// <summary>Why a privileged action was taken, typed by the person who took it. No patient data.</summary>
    public string? Reason { get; set; }
}
