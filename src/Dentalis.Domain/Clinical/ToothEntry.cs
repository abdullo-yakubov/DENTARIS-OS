using Dentalis.Domain.Common;

namespace Dentalis.Domain.Clinical;

/// <summary>
/// The five clinically distinct kinds of tooth information. They are kept as separate kinds of entry
/// (never one "tooth state" enum), so a tooth can simultaneously have a finding, a diagnosis,
/// an existing restoration and a planned procedure.
/// </summary>
public enum ToothEntryKind { Finding = 0, Diagnosis = 1, ExistingRestoration = 2, PlannedProcedure = 3, CompletedProcedure = 4 }

/// <summary>
/// Append-only chart journal. Entries are never edited or deleted: a superseded entry is resolved with an
/// author, a time and a reason, so the full history of a tooth can be reconstructed.
/// <see cref="Code"/> comes from a clinical dictionary whose content is UNVALIDATED until a dentist signs it off.
/// </summary>
public sealed class ToothEntry : Entity, ITenantOwned
{
    public Guid OrganizationId { get; set; }
    public Guid PatientId { get; private set; }
    public int ToothNumber { get; private set; }
    public ToothSurface Surfaces { get; private set; }
    public ToothEntryKind Kind { get; private set; }
    public string Code { get; private set; } = string.Empty;
    public string? Note { get; private set; }
    public Guid RecordedById { get; private set; }
    /// <summary>For a completed procedure: the planned procedure it fulfils.</summary>
    public Guid? SourceEntryId { get; private set; }
    public DateTimeOffset? ResolvedAt { get; private set; }
    public Guid? ResolvedById { get; private set; }
    public string? ResolutionReason { get; private set; }

    public bool IsActive => ResolvedAt is null;

    public static ToothEntry Create(Guid patientId, int tooth, ToothSurface surfaces, ToothEntryKind kind,
        string code, string? note, Guid recordedBy, Guid? sourceEntryId = null)
    {
        if (!Fdi.IsValid(tooth)) throw new ArgumentException("Not a valid FDI tooth number.", nameof(tooth));
        if (string.IsNullOrWhiteSpace(code)) throw new ArgumentException("Code is required.", nameof(code));
        if (code.Length > 64) throw new ArgumentException("Code is too long.", nameof(code));
        if (surfaces < 0 || surfaces > (ToothSurface.Mesial | ToothSurface.Distal | ToothSurface.Occlusal | ToothSurface.Buccal | ToothSurface.Lingual))
            throw new ArgumentException("Unknown surface.", nameof(surfaces));
        if (sourceEntryId is not null && kind != ToothEntryKind.CompletedProcedure)
            throw new ArgumentException("Only a completed procedure may reference a planned one.", nameof(sourceEntryId));
        return new ToothEntry
        {
            PatientId = patientId, ToothNumber = tooth, Surfaces = surfaces, Kind = kind,
            Code = code.Trim(), Note = string.IsNullOrWhiteSpace(note) ? null : note.Trim(),
            RecordedById = recordedBy, SourceEntryId = sourceEntryId,
        };
    }

    public void Resolve(Guid by, string reason, DateTimeOffset at)
    {
        if (!IsActive) throw new InvalidOperationException("The entry is already resolved.");
        if (string.IsNullOrWhiteSpace(reason)) throw new ArgumentException("A reason is required.", nameof(reason));
        ResolvedAt = at; ResolvedById = by; ResolutionReason = reason.Trim();
    }
}
