using Dentalis.Domain.Common;

namespace Dentalis.Domain.Organizations;

/// <summary>A treatment room inside a branch (Clinic). Rooms are archived, never deleted, so history keeps pointing at them.</summary>
public sealed class Room : Entity, ITenantOwned
{
    public Guid OrganizationId { get; set; }
    public Guid ClinicId { get; private set; }
    public string Name { get; private set; } = string.Empty;
    public bool IsActive { get; private set; } = true;

    public static Room Create(Guid clinicId, string name)
    {
        if (string.IsNullOrWhiteSpace(name) || name.Trim().Length > 100) throw new ArgumentException("Name is required (max 100).", nameof(name));
        return new Room { ClinicId = clinicId, Name = name.Trim() };
    }

    public void Archive() => IsActive = false;
}

/// <summary>A dental chair (treatment place) in a room. An appointment may reserve a chair; a chair cannot be double-booked.</summary>
public sealed class Chair : Entity, ITenantOwned
{
    public Guid OrganizationId { get; set; }
    public Guid RoomId { get; private set; }
    public string Name { get; private set; } = string.Empty;
    public bool IsActive { get; private set; } = true;

    public static Chair Create(Guid roomId, string name)
    {
        if (string.IsNullOrWhiteSpace(name) || name.Trim().Length > 100) throw new ArgumentException("Name is required (max 100).", nameof(name));
        return new Chair { RoomId = roomId, Name = name.Trim() };
    }

    public void Archive() => IsActive = false;
}
