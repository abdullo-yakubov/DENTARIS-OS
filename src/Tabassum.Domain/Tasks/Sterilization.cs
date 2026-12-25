using Tabassum.Domain.Common;

namespace Tabassum.Domain.Tasks;

/// <summary>Sterile shelf life used to refuse old packs. A conservative default, not yet validated by the clinic (UNVALIDATED).</summary>
public static class SterileShelfLife
{
    public const int Days = 30;
}

/// <summary>
/// Which sterilization cycle was used at which visit. Append-only: a mistake is cancelled by a second row that points to
/// the first (<see cref="ReversesId"/>) and states why. The patient is derived from the visit, never copied here.
/// </summary>
public sealed class SterilizationUse : Entity, ITenantOwned
{
    public Guid OrganizationId { get; set; }
    public Guid CycleId { get; private set; }
    public Guid AppointmentId { get; private set; }
    public Guid RecordedById { get; private set; }
    public Guid? ReversesId { get; private set; }
    public string? Reason { get; private set; }

    public static SterilizationUse Link(Guid cycleId, Guid appointmentId, Guid by) =>
        new() { CycleId = cycleId, AppointmentId = appointmentId, RecordedById = by };

    public SterilizationUse Reverse(string reason, Guid by)
    {
        if (ReversesId is not null) throw new InvalidOperationException("A cancellation entry cannot be cancelled.");
        if (string.IsNullOrWhiteSpace(reason) || reason.Trim().Length > 500) throw new ArgumentException("A reason is required (max 500).", nameof(reason));
        return new SterilizationUse { CycleId = CycleId, AppointmentId = AppointmentId, RecordedById = by, ReversesId = Id, Reason = reason.Trim() };
    }
}

/// <summary>A cycle found to be failed after it was recorded as passed. The cycle row itself stays untouched.</summary>
public sealed class SterilizationRecall : Entity, ITenantOwned
{
    public Guid OrganizationId { get; set; }
    public Guid CycleId { get; private set; }
    public Guid RecordedById { get; private set; }
    public string Reason { get; private set; } = string.Empty;

    public static SterilizationRecall Create(Guid cycleId, string reason, Guid by)
    {
        if (string.IsNullOrWhiteSpace(reason) || reason.Trim().Length > 500) throw new ArgumentException("A reason is required (max 500).", nameof(reason));
        return new SterilizationRecall { CycleId = cycleId, RecordedById = by, Reason = reason.Trim() };
    }
}
