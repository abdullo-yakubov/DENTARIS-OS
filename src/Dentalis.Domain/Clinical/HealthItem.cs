using Dentalis.Domain.Common;

namespace Dentalis.Domain.Clinical;

public enum HealthItemKind { Allergy = 0, Condition = 1, Contraindication = 2, Medication = 3 }
public enum HealthSeverity { Mild = 0, Moderate = 1, Severe = 2 }

/// <summary>
/// Patient medical history entry (allergy, condition, contraindication, current medication). Append-only like the tooth chart:
/// an entry is never edited or deleted; when it stops being true it is resolved with author, time and reason.
/// Content is entered by clinicians; no medical conclusions are drawn by the system.
/// </summary>
public sealed class HealthItem : Entity, ITenantOwned
{
    public Guid OrganizationId { get; set; }
    public Guid PatientId { get; private set; }
    public HealthItemKind Kind { get; private set; }
    public string Name { get; private set; } = string.Empty;
    public HealthSeverity Severity { get; private set; }
    public string? Note { get; private set; }
    public Guid RecordedById { get; private set; }
    public DateTimeOffset? ResolvedAt { get; private set; }
    public Guid? ResolvedById { get; private set; }
    public string? ResolutionReason { get; private set; }

    public bool IsActive => ResolvedAt is null;

    public static HealthItem Create(Guid patientId, HealthItemKind kind, string name, HealthSeverity severity, string? note, Guid recordedBy)
    {
        if (string.IsNullOrWhiteSpace(name)) throw new ArgumentException("Name is required.", nameof(name));
        if (name.Trim().Length > 200) throw new ArgumentException("Name is too long.", nameof(name));
        if (!Enum.IsDefined(kind)) throw new ArgumentException("Unknown kind.", nameof(kind));
        if (!Enum.IsDefined(severity)) throw new ArgumentException("Unknown severity.", nameof(severity));
        return new HealthItem
        {
            PatientId = patientId, Kind = kind, Name = name.Trim(), Severity = severity,
            Note = string.IsNullOrWhiteSpace(note) ? null : note.Trim(), RecordedById = recordedBy,
        };
    }

    public void Resolve(Guid by, string reason, DateTimeOffset at)
    {
        if (!IsActive) throw new InvalidOperationException("The entry is already resolved.");
        if (string.IsNullOrWhiteSpace(reason)) throw new ArgumentException("A reason is required.", nameof(reason));
        ResolvedAt = at; ResolvedById = by; ResolutionReason = reason.Trim();
    }
}
