namespace Tabassum.Domain.Common;

public abstract class Entity
{
    public Guid Id { get; protected set; } = Guid.CreateVersion7();
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
}

/// <summary>Marks an aggregate that belongs to exactly one organization (tenant).</summary>
public interface ITenantOwned
{
    Guid OrganizationId { get; set; }
}
