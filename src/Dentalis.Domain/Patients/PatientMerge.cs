using Dentalis.Domain.Common;

namespace Dentalis.Domain.Patients;

/// <summary>
/// One merge of two patient cards: who, when, why and what was copied onto the main card. Append-only: the only change ever
/// made afterwards is the undo mark. The re-pointed rows are listed in <see cref="PatientMergeRow"/>.
/// </summary>
public sealed class PatientMerge : Entity, ITenantOwned
{
    public const int MaxReason = 500;
    public Guid OrganizationId { get; set; }
    public Guid MasterPatientId { get; private set; }
    public Guid MergedPatientId { get; private set; }
    public string Reason { get; private set; } = string.Empty;
    public Guid MergedById { get; private set; }
    public DateTimeOffset MergedAt { get; private set; }
    /// <summary>JSON list of demographic fields copied to the main card, with their values before and after.</summary>
    public string FieldChanges { get; private set; } = "[]";
    public bool MergedWasArchived { get; private set; }
    public DateTimeOffset? UndoneAt { get; private set; }
    public Guid? UndoneById { get; private set; }
    public string? UndoReason { get; private set; }

    private PatientMerge() { }

    public static PatientMerge Create(Guid master, Guid merged, string reason, Guid by, DateTimeOffset at, string fieldChanges, bool mergedWasArchived)
    {
        if (master == merged) throw new ArgumentException("A card cannot be merged into itself.", nameof(merged));
        if (string.IsNullOrWhiteSpace(reason)) throw new ArgumentException("A reason is required.", nameof(reason));
        return new PatientMerge
        {
            MasterPatientId = master, MergedPatientId = merged, Reason = reason.Trim(), MergedById = by, MergedAt = at,
            FieldChanges = fieldChanges, MergedWasArchived = mergedWasArchived,
        };
    }

    public void Undo(string reason, Guid by, DateTimeOffset at)
    {
        if (UndoneAt is not null) throw new InvalidOperationException("Already undone.");
        if (string.IsNullOrWhiteSpace(reason)) throw new ArgumentException("A reason is required.", nameof(reason));
        UndoneAt = at; UndoneById = by; UndoReason = reason.Trim();
    }
}

/// <summary>Journal line of a merge: one row whose patient reference was re-pointed. Never changed or deleted.</summary>
public sealed class PatientMergeRow : Entity, ITenantOwned
{
    public Guid OrganizationId { get; set; }
    public Guid MergeId { get; private set; }
    /// <summary>Entity type name from the persistence model (not a user-supplied value).</summary>
    public string EntityName { get; private set; } = string.Empty;
    public Guid RowId { get; private set; }

    private PatientMergeRow() { }

    public static PatientMergeRow Create(Guid mergeId, string entityName, Guid rowId) =>
        new() { MergeId = mergeId, EntityName = entityName, RowId = rowId };
}

/// <summary>A person decided that two cards are different people, so the pair is not offered again.</summary>
public sealed class PatientDuplicateDismissal : Entity, ITenantOwned
{
    public Guid OrganizationId { get; set; }
    /// <summary>The smaller of the two ids, so a pair has exactly one representation.</summary>
    public Guid PatientAId { get; private set; }
    public Guid PatientBId { get; private set; }
    public Guid DismissedById { get; private set; }

    private PatientDuplicateDismissal() { }

    public static (Guid A, Guid B) Order(Guid x, Guid y) => x.CompareTo(y) <= 0 ? (x, y) : (y, x);

    public static PatientDuplicateDismissal Create(Guid first, Guid second, Guid by)
    {
        if (first == second) throw new ArgumentException("A pair needs two different cards.", nameof(second));
        var (a, b) = Order(first, second);
        return new PatientDuplicateDismissal { PatientAId = a, PatientBId = b, DismissedById = by };
    }
}
