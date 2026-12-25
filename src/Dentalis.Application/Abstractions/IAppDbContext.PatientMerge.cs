using Dentalis.Domain.Patients;
using Microsoft.EntityFrameworkCore;

namespace Dentalis.Application.Abstractions;

public partial interface IAppDbContext
{
    DbSet<PatientMerge> PatientMerges { get; }
    DbSet<PatientMergeRow> PatientMergeRows { get; }
    DbSet<PatientDuplicateDismissal> PatientDuplicateDismissals { get; }
}

/// <summary>Number of rows of one kind that belong to a patient. Counts only, never content.</summary>
public sealed record PatientRowCount(string EntityName, int Count);

public sealed record PatientIdPair(Guid FirstId, Guid SecondId);

/// <summary>
/// Set-based operations over every tenant-owned table that has a <c>PatientId</c>, discovered from the persistence model so
/// that tables added later are covered. Only the <c>PatientId</c> column is ever written. Every call is scoped to one
/// organization and takes part in the caller's transaction.
/// </summary>
public interface IPatientRowStore
{
    IReadOnlyList<string> EntityNames { get; }
    /// <summary>Locks both patient rows in a stable order until the transaction ends.</summary>
    Task LockPatientsAsync(Guid organizationId, Guid first, Guid second, CancellationToken ct);
    Task<IReadOnlyList<PatientRowCount>> CountAsync(Guid organizationId, Guid patientId, CancellationToken ct);
    /// <summary>Re-points every row of one kind and returns the ids of the rows changed.</summary>
    Task<IReadOnlyList<Guid>> MoveAllAsync(Guid organizationId, string entityName, Guid from, Guid to, CancellationToken ct);
    /// <summary>Re-points the listed rows that still belong to <paramref name="from"/>; returns how many were changed.</summary>
    Task<int> MoveAsync(Guid organizationId, string entityName, IReadOnlyList<Guid> ids, Guid from, Guid to, CancellationToken ct);
    /// <summary>How many of these rows still exist but no longer belong to the patient.</summary>
    Task<int> CountElsewhereAsync(Guid organizationId, string entityName, IReadOnlyList<Guid> ids, Guid patientId, CancellationToken ct);
    /// <summary>True when a row of the patient outside <paramref name="movedIds"/> refers to one of them.</summary>
    Task<bool> HasOutsideLinksAsync(Guid organizationId, Guid patientId, IReadOnlyList<Guid> movedIds, CancellationToken ct);
    /// <summary>Pairs of active cards sharing a blocking key (phone, birth date + name prefix, folded name), dismissed pairs excluded.</summary>
    Task<IReadOnlyList<PatientIdPair>> FindCandidatePairsAsync(Guid organizationId, int limit, CancellationToken ct);
}
