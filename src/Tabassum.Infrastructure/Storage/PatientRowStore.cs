using Tabassum.Application;
using Tabassum.Application.Abstractions;
using Tabassum.Domain.Common;
using Tabassum.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata;
using Npgsql;

// EF1002: the interpolated parts are quoted table and column names from the EF model and constants, never input; values are parameters.
#pragma warning disable EF1002

namespace Tabassum.Infrastructure.Storage;

/// <summary>
/// Raw SQL because a generic, set-based UPDATE of one column over every patient-scoped table cannot be written in LINQ and
/// must not touch concurrency columns or load clinical content. Table and column names come only from the EF model; every
/// value is a parameter; every statement is filtered by organization.
/// </summary>
public sealed class PatientRowStore(TabassumDbContext db) : IPatientRowStore
{
    private const string PatientIdName = "PatientId";
    private const int MaxBlockSize = 50;
    private IReadOnlyList<Table>? _tables;

    private sealed record Table(string Entity, string Name, string Id, string Organization, string Patient, IReadOnlyList<string> Links);

    private IReadOnlyList<Table> Tables => _tables ??= Discover(db.Model);

    public IReadOnlyList<string> EntityNames => Tables.Select(t => t.Entity).ToList();

    private static List<Table> Discover(IReadOnlyModel model)
    {
        var tables = new List<Table>();
        foreach (var type in model.GetEntityTypes())
        {
            if (type.BaseType is not null || type.IsOwned() || !typeof(ITenantOwned).IsAssignableFrom(type.ClrType)) continue;
            if (type.FindProperty(PatientIdName) is not { } patient || type.GetTableName() is not { } table) continue;
            // Failing loudly is safer than silently leaving rows behind on the merged card.
            var id = type.FindProperty("Id");
            if (id is null || id.ClrType != typeof(Guid))
                throw new InvalidOperationException($"{type.ClrType.Name} has a PatientId but no Guid Id and cannot be merged.");
            var links = type.GetProperties()
                .Where(p => (p.ClrType == typeof(Guid) || p.ClrType == typeof(Guid?)) && p.Name is not ("Id" or nameof(ITenantOwned.OrganizationId) or PatientIdName))
                .Select(p => Quote(p.GetColumnName())).ToList();
            var schema = type.GetSchema() is { } s ? Quote(s) + "." : string.Empty;
            tables.Add(new Table(type.ClrType.Name, schema + Quote(table), Quote(id.GetColumnName()),
                Quote(type.FindProperty(nameof(ITenantOwned.OrganizationId))!.GetColumnName()), Quote(patient.GetColumnName()), links));
        }
        return tables.OrderBy(t => t.Entity, StringComparer.Ordinal).ToList();
    }

    private static string Quote(string identifier) => "\"" + identifier.Replace("\"", "\"\"") + "\"";

    private Table Find(string entityName) => Tables.FirstOrDefault(t => t.Entity == entityName)
        ?? throw new ConflictException("Records of the merge can no longer be located.", "merge.undo_superseded");

    private static NpgsqlParameter P(string name, object value) => new(name, value);
    private static NpgsqlParameter Ids(string name, IEnumerable<Guid> ids) => new(name, ids.ToArray());

    public async Task LockPatientsAsync(Guid organizationId, Guid first, Guid second, CancellationToken ct) =>
        await Guard(() => db.Database.SqlQueryRaw<Guid>(
            """SELECT "Id" AS "Value" FROM "Patients" WHERE "OrganizationId" = @org AND "Id" = ANY(@ids) ORDER BY "Id" FOR UPDATE""",
            P("org", organizationId), Ids("ids", [first, second])).ToListAsync(ct));

    public async Task<IReadOnlyList<PatientRowCount>> CountAsync(Guid organizationId, Guid patientId, CancellationToken ct)
    {
        var counts = new List<PatientRowCount>();
        foreach (var t in Tables)
        {
            var result = await db.Database.SqlQueryRaw<int>(
                $"""SELECT count(*)::int AS "Value" FROM {t.Name} WHERE {t.Organization} = @org AND {t.Patient} = @patient""",
                P("org", organizationId), P("patient", patientId)).ToListAsync(ct);
            counts.Add(new PatientRowCount(t.Entity, result[0]));
        }
        return counts;
    }

    public async Task<IReadOnlyList<Guid>> MoveAllAsync(Guid organizationId, string entityName, Guid from, Guid to, CancellationToken ct)
    {
        var t = Find(entityName);
        var ids = await Guard(() => db.Database.SqlQueryRaw<Guid>(
            $"""SELECT {t.Id} AS "Value" FROM {t.Name} WHERE {t.Organization} = @org AND {t.Patient} = @patient FOR UPDATE""",
            P("org", organizationId), P("patient", from)).ToListAsync(ct));
        if (ids.Count > 0 && await MoveAsync(organizationId, entityName, ids, from, to, ct) != ids.Count)
            throw new ConflictException("Records changed while merging. Retry.", "merge.concurrent");
        return ids;
    }

    public async Task<int> MoveAsync(Guid organizationId, string entityName, IReadOnlyList<Guid> ids, Guid from, Guid to, CancellationToken ct)
    {
        var t = Find(entityName);
        return await Guard(() => db.Database.ExecuteSqlRawAsync(
            $"UPDATE {t.Name} SET {t.Patient} = @to WHERE {t.Organization} = @org AND {t.Patient} = @from AND {t.Id} = ANY(@ids)",
            new object[] { P("to", to), P("org", organizationId), P("from", from), Ids("ids", ids) }, ct));
    }

    public async Task<int> CountElsewhereAsync(Guid organizationId, string entityName, IReadOnlyList<Guid> ids, Guid patientId, CancellationToken ct)
    {
        var t = Find(entityName);
        var result = await db.Database.SqlQueryRaw<int>(
            $"""SELECT count(*)::int AS "Value" FROM {t.Name} WHERE {t.Organization} = @org AND {t.Id} = ANY(@ids) AND {t.Patient} IS DISTINCT FROM @patient""",
            P("org", organizationId), Ids("ids", ids), P("patient", patientId)).ToListAsync(ct);
        return result[0];
    }

    public async Task<bool> HasOutsideLinksAsync(Guid organizationId, Guid patientId, IReadOnlyList<Guid> movedIds, CancellationToken ct)
    {
        if (movedIds.Count == 0) return false;
        foreach (var t in Tables)
        {
            foreach (var column in t.Links)
            {
                var result = await db.Database.SqlQueryRaw<bool>(
                    $"""SELECT EXISTS (SELECT 1 FROM {t.Name} WHERE {t.Organization} = @org AND {t.Patient} = @patient AND {column} = ANY(@ids) AND NOT ({t.Id} = ANY(@ids))) AS "Value" """,
                    P("org", organizationId), P("patient", patientId), Ids("ids", movedIds)).ToListAsync(ct);
                if (result[0]) return true;
            }
        }
        return false;
    }

    private sealed class Pair
    {
        public Guid FirstId { get; set; }
        public Guid SecondId { get; set; }
    }

    /// <summary>SQL twin of <c>DuplicateScoring.Fold</c>: Tajik/Russian variants are translated, ъ/ь dropped, punctuation removed.</summary>
    private static string Fold(string column) =>
        $"replace(regexp_replace(lower(translate({column}, 'ӢӣҶҷЖжҲҳҚқҒғӮӯЁёЙйЪъЬь', 'ииччччххккггууееии')), '[^[:alpha:]]', '', 'g'), 'дч', 'ч')";

    public async Task<IReadOnlyList<PatientIdPair>> FindCandidatePairsAsync(Guid organizationId, int limit, CancellationToken ct)
    {
        var sql = $"""
            WITH active AS (
                SELECT "Id" AS id, {Fold("\"LastName\"")} AS ln, {Fold("\"FirstName\"")} AS fn,
                       right(regexp_replace(coalesce("Phone", ''), '[^0-9]', '', 'g'), 9) AS ph, "BirthDate" AS bd
                FROM "Patients"
                WHERE "OrganizationId" = @org AND NOT "IsArchived" AND "MergedIntoId" IS NULL
            ),
            keys AS (
                SELECT id, 'p:' || ph AS k FROM active WHERE length(ph) >= 7
                UNION SELECT id, 'd:' || bd::text || ':' || left(ln, 2) FROM active WHERE bd IS NOT NULL
                UNION SELECT id, 'd:' || bd::text || ':' || left(fn, 2) FROM active WHERE bd IS NOT NULL
                UNION SELECT id, 'n:' || least(ln, fn) || '|' || greatest(ln, fn) FROM active
            ),
            blocks AS (SELECT k FROM keys GROUP BY k HAVING count(*) BETWEEN 2 AND {MaxBlockSize})
            SELECT DISTINCT a.id AS "FirstId", b.id AS "SecondId"
            FROM blocks
            JOIN keys a ON a.k = blocks.k
            JOIN keys b ON b.k = blocks.k AND a.id < b.id
            WHERE NOT EXISTS (
                SELECT 1 FROM "PatientDuplicateDismissals" d
                WHERE d."OrganizationId" = @org AND d."PatientAId" = a.id AND d."PatientBId" = b.id)
            ORDER BY 1, 2
            LIMIT @limit
            """;
        var rows = await db.Database.SqlQueryRaw<Pair>(sql, P("org", organizationId), P("limit", limit)).ToListAsync(ct);
        return rows.Select(r => new PatientIdPair(r.FirstId, r.SecondId)).ToList();
    }

    /// <summary>Raw statements bypass SaveChanges, so database conflicts are translated here.</summary>
    private static async Task<T> Guard<T>(Func<Task<T>> run)
    {
        try { return await run(); }
        catch (Exception ex) when (FindPostgres(ex) is { } pg)
        {
            throw pg.SqlState switch
            {
                PostgresErrorCodes.ExclusionViolation => new ConflictException("The patient would have overlapping appointments.", "merge.appointment_overlap"),
                PostgresErrorCodes.UniqueViolation => new ConflictException("Both cards hold a record that may exist only once.", "merge.unique_conflict"),
                PostgresErrorCodes.DeadlockDetected or PostgresErrorCodes.SerializationFailure or PostgresErrorCodes.LockNotAvailable =>
                    new ConflictException("The records are being changed by someone else. Retry.", "merge.concurrent"),
                _ => new ConflictException("The records could not be moved.", "merge.blocked"),
            };
        }
    }

    private static PostgresException? FindPostgres(Exception? ex)
    {
        for (; ex is not null; ex = ex.InnerException) if (ex is PostgresException pg) return pg;
        return null;
    }
}
