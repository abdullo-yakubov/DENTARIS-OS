using Tabassum.Domain.Tasks;

namespace Tabassum.Application.Tasks;

public sealed record ExistingTask(Guid Id, TaskKind Kind, string Key, TaskState State, bool ResolvedBySystem);

public sealed record Reconciliation(
    IReadOnlyList<TaskDraft> Create,
    IReadOnlyList<(Guid Id, TaskDraft Draft)> Reopen,
    IReadOnlyList<(Guid Id, TaskDraft Draft)> Refresh,
    IReadOnlyList<Guid> Resolve);

public static class Reconciler
{
    /// <summary>
    /// Compares what the rules want with what exists. A key that a person closed stays closed; a key the system closed
    /// comes back when its reason comes back. Only kinds that were evaluated are closed, so a disabled rule changes nothing.
    /// </summary>
    public static Reconciliation Plan(IEnumerable<TaskDraft> drafts, IEnumerable<ExistingTask> existing, IReadOnlySet<TaskKind> evaluated)
    {
        var wanted = drafts.DistinctBy(d => d.Key).ToDictionary(d => d.Key);
        var create = new List<TaskDraft>();
        var reopen = new List<(Guid, TaskDraft)>();
        var refresh = new List<(Guid, TaskDraft)>();
        var resolve = new List<Guid>();
        var known = new HashSet<string>();
        foreach (var task in existing)
        {
            known.Add(task.Key);
            var open = task.State is TaskState.Open or TaskState.InProgress;
            if (wanted.TryGetValue(task.Key, out var draft))
            {
                if (open) refresh.Add((task.Id, draft));
                else if (task.ResolvedBySystem) reopen.Add((task.Id, draft));
            }
            else if (open && evaluated.Contains(task.Kind)) resolve.Add(task.Id);
        }
        create.AddRange(wanted.Values.Where(d => !known.Contains(d.Key)));
        return new Reconciliation(create, reopen, refresh, resolve);
    }
}
