using System.Text.Json;
using Dentalis.Application.Abstractions;
using Dentalis.Application.Scheduling;
using Dentalis.Domain.Clinical;
using Dentalis.Domain.Finance;
using Dentalis.Domain.Inventory;
using Dentalis.Domain.Scheduling;
using Dentalis.Domain.Tasks;
using Microsoft.EntityFrameworkCore;

namespace Dentalis.Application.Tasks;

public sealed record KindCount(TaskKind Kind, int Created, int Resolved);

/// <summary>
/// Evaluates the rules for the organization of the current context (isolation comes from the context's query filters)
/// and reconciles the task list. Runs of one organization are serialized by a database advisory lock; the unique
/// deduplication index is the second line of defence.
/// </summary>
public sealed class CareTaskEngine(IAppDbContext db, TimeProvider clock)
{
    public static async Task<IReadOnlyList<RuleConfig>> ConfigsAsync(IAppDbContext db, CancellationToken ct)
    {
        var saved = await db.TaskRuleSettings.AsNoTracking().ToListAsync(ct);
        return CareRules.Defaults.Select(d => saved.FirstOrDefault(s => s.Kind == d.Kind) is { } s
            ? new RuleConfig(s.Kind, s.Enabled, s.Threshold, s.Priority, s.DueInDays, s.AssigneeRole)
            : d).ToList();
    }

    /// <summary>Creates, reopens and closes tasks, and commits.</summary>
    public async Task<IReadOnlyList<KindCount>> RunAsync(Guid organizationId, CancellationToken ct)
    {
        await using var tx = await db.BeginTransactionAsync(ct);
        await db.LockAsync($"care-tasks:{organizationId:N}", ct);
        var time = new RuleClock(clock.GetUtcNow(), await db.ZoneAsync(ct));
        var configs = (await ConfigsAsync(db, ct)).Where(c => c.Enabled).ToDictionary(c => c.Kind);
        var plan = await PlanAsync(configs.Values, time, ct);

        foreach (var draft in plan.Result.Create)
        {
            var config = configs[draft.Kind];
            var task = CareTask.FromRule(draft.Kind, draft.Key, draft.PatientId, draft.SubjectId, Serialize(draft.Params),
                config.Priority, time.Today.AddDays(config.DueInDays), config.AssigneeRole);
            db.CareTasks.Add(task);
            db.CareTaskEvents.Add(CareTaskEvent.Create(task.Id, TaskEventType.Created, null));
        }
        foreach (var (id, draft) in plan.Result.Reopen)
        {
            var task = plan.Tasks[id];
            task.Reopen(time.Today.AddDays(configs[draft.Kind].DueInDays));
            task.Refresh(Serialize(draft.Params));
            db.CareTaskEvents.Add(CareTaskEvent.Create(id, TaskEventType.Reopened, null));
        }
        foreach (var (id, draft) in plan.Result.Refresh) plan.Tasks[id].Refresh(Serialize(draft.Params));
        foreach (var id in plan.Result.Resolve)
        {
            plan.Tasks[id].ResolveBySystem(time.Now);
            db.CareTaskEvents.Add(CareTaskEvent.Create(id, TaskEventType.AutoResolved, null));
        }

        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return Summarize(plan);
    }

    /// <summary>What a run with these settings would do. Writes nothing.</summary>
    public async Task<IReadOnlyList<KindCount>> PreviewAsync(IReadOnlyList<RuleConfig> configs, CancellationToken ct)
    {
        var time = new RuleClock(clock.GetUtcNow(), await db.ZoneAsync(ct));
        return Summarize(await PlanAsync(configs.Where(c => c.Enabled).ToList(), time, ct, track: false));
    }

    private sealed record Planned(Reconciliation Result, Dictionary<Guid, CareTask> Tasks);

    private async Task<Planned> PlanAsync(IEnumerable<RuleConfig> configs, RuleClock time, CancellationToken ct, bool track = true)
    {
        var enabled = configs.ToList();
        var drafts = new List<TaskDraft>();
        foreach (var config in enabled) drafts.AddRange(await EvaluateAsync(config, time, ct));

        var kinds = enabled.Select(c => c.Kind).ToHashSet();
        var keys = drafts.Select(d => d.Key).ToList();
        var query = db.CareTasks.Where(t => t.DedupKey != null
            && (t.State == TaskState.Open || t.State == TaskState.InProgress || keys.Contains(t.DedupKey)));
        if (!track) query = query.AsNoTracking();
        var tasks = await query.ToListAsync(ct);
        var existing = tasks.Select(t => new ExistingTask(t.Id, t.Kind, t.DedupKey!, t.State, t.ResolvedBySystem));
        return new Planned(Reconciler.Plan(drafts, existing, kinds), tasks.ToDictionary(t => t.Id));
    }

    private static IReadOnlyList<KindCount> Summarize(Planned plan)
    {
        var created = plan.Result.Create.Select(d => d.Kind).Concat(plan.Result.Reopen.Select(r => r.Draft.Kind)).ToList();
        var resolved = plan.Result.Resolve.Select(id => plan.Tasks[id].Kind).ToList();
        return CareRules.Defaults.Select(d => new KindCount(d.Kind, created.Count(k => k == d.Kind), resolved.Count(k => k == d.Kind))).ToList();
    }

    private static string Serialize(IReadOnlyDictionary<string, string> values) =>
        JsonSerializer.Serialize(values.OrderBy(x => x.Key, StringComparer.Ordinal).ToDictionary(x => x.Key, x => x.Value));

    private async Task<IEnumerable<TaskDraft>> EvaluateAsync(RuleConfig config, RuleClock time, CancellationToken ct)
    {
        var n = config.Threshold;
        return config.Kind switch
        {
            TaskKind.Recall => CareRules.Recall(await HistoryAsync(time, ct), time, n),
            TaskKind.NoShow => await NoShowDraftsAsync(time, n, ct),
            TaskKind.PlanUnaccepted => CareRules.PlanUnaccepted(await PlansAsync(time, PlanStatus.Proposed, ct), time, n),
            TaskKind.PlanUnscheduled => CareRules.PlanUnscheduled(await PlansAsync(time, PlanStatus.Accepted, ct), time, n),
            TaskKind.Debt => CareRules.Debt(await DebtsAsync(ct), time, n),
            TaskKind.Birthday => CareRules.Birthday(await BirthdaysAsync(ct), time, n),
            TaskKind.UnconfirmedVisit => CareRules.UnconfirmedVisit(await UpcomingAsync(time, ct), time, n),
            TaskKind.LabOverdue => CareRules.LabOverdue(await db.LabOrders.AsNoTracking().Where(o => o.Status == LabOrderStatus.Sent)
                .Select(o => new LabRow(o.Id, o.PatientId, o.LabName, o.DueOn, o.Status)).ToListAsync(ct), time, n),
            TaskKind.EquipmentService => CareRules.EquipmentService(await db.Equipment.AsNoTracking().Where(e => e.IsActive)
                .Select(e => new EquipmentRow(e.Id, e.Name, e.NextServiceOn, e.IsActive)).ToListAsync(ct), time, n),
            TaskKind.LowStock => CareRules.LowStock(await StockAsync(time, ct)),
            TaskKind.ExpiringStock => CareRules.ExpiringStock(await BatchesAsync(ct), time, n),
            TaskKind.HealthMissing => CareRules.HealthMissing(await FirstVisitsAsync(time, ct), time, n),
            _ => [],
        };
    }

    // ---------- loaders: every query goes through the tenant filters ----------

    private IQueryable<Guid> ActivePatients() => db.Patients.Where(p => !p.IsArchived).Select(p => p.Id);

    private async Task<Dictionary<Guid, DateTimeOffset>> LastVisitsAsync(CancellationToken ct) =>
        await db.Appointments.AsNoTracking()
            .Where(a => a.Status == AppointmentStatus.Completed || a.Status == AppointmentStatus.Arrived || a.Status == AppointmentStatus.InProgress)
            .GroupBy(a => a.PatientId)
            .Select(g => new { PatientId = g.Key, Last = g.Max(x => x.StartsAt) })
            .ToDictionaryAsync(x => x.PatientId, x => x.Last, ct);

    private async Task<HashSet<Guid>> WithFutureVisitAsync(RuleClock time, CancellationToken ct)
    {
        var now = time.Now;
        return (await db.Appointments.AsNoTracking()
            .Where(a => a.StartsAt > now && a.Status != AppointmentStatus.Cancelled && a.Status != AppointmentStatus.NoShow)
            .Select(a => a.PatientId).Distinct().ToListAsync(ct)).ToHashSet();
    }

    private async Task<List<VisitHistoryRow>> HistoryAsync(RuleClock time, CancellationToken ct)
    {
        var last = await LastVisitsAsync(ct);
        var future = await WithFutureVisitAsync(time, ct);
        var active = await ActivePatients().ToListAsync(ct);
        return active.Where(last.ContainsKey).Select(id => new VisitHistoryRow(id, last[id], future.Contains(id))).ToList();
    }

    private async Task<IEnumerable<TaskDraft>> NoShowDraftsAsync(RuleClock time, int days, CancellationToken ct)
    {
        var open = (await db.CareTasks.AsNoTracking()
            .Where(t => t.Kind == TaskKind.NoShow && t.SubjectId != null && (t.State == TaskState.Open || t.State == TaskState.InProgress))
            .Select(t => t.SubjectId!.Value).ToListAsync(ct)).ToHashSet();
        var from = time.Now.AddDays(-days - 1);
        var openIds = open.ToList();
        var active = ActivePatients();
        var missed = await db.Appointments.AsNoTracking()
            .Where(a => a.Status == AppointmentStatus.NoShow && (a.StartsAt >= from || openIds.Contains(a.Id)) && active.Contains(a.PatientId))
            .Select(a => new { a.Id, a.PatientId, a.StartsAt }).ToListAsync(ct);
        var ids = missed.Select(m => m.PatientId).Distinct().ToList();
        var since = missed.Count == 0 ? time.Now : missed.Min(m => m.StartsAt);
        var others = await db.Appointments.AsNoTracking()
            .Where(a => ids.Contains(a.PatientId) && a.StartsAt >= since && a.Status != AppointmentStatus.Cancelled && a.Status != AppointmentStatus.NoShow)
            .Select(a => new { a.PatientId, a.StartsAt }).ToListAsync(ct);
        var rows = missed.Select(m => new NoShowRow(m.Id, m.PatientId, m.StartsAt,
            others.Any(o => o.PatientId == m.PatientId && o.StartsAt > m.StartsAt)));
        return CareRules.NoShow(rows.ToList(), time, days, open);
    }

    private async Task<List<PlanRow>> PlansAsync(RuleClock time, PlanStatus status, CancellationToken ct)
    {
        var active = ActivePatients();
        var plans = await db.TreatmentPlans.AsNoTracking().Where(p => p.Status == status && active.Contains(p.PatientId))
            .Select(p => new { p.Id, p.PatientId, p.Status, p.ConsentAt, p.UpdatedAt }).ToListAsync(ct);
        var ids = plans.Select(p => p.Id).ToList();
        var open = await db.TreatmentPlanItems.AsNoTracking().Where(i => ids.Contains(i.PlanId) && i.DoneAt == null)
            .GroupBy(i => i.PlanId).Select(g => new { PlanId = g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.PlanId, x => x.Count, ct);
        var future = await WithFutureVisitAsync(time, ct);
        var last = await LastVisitsAsync(ct);
        return plans.Select(p => new PlanRow(p.Id, p.PatientId, p.Status,
            status == PlanStatus.Accepted ? p.ConsentAt ?? p.UpdatedAt : p.UpdatedAt,
            open.GetValueOrDefault(p.Id), future.Contains(p.PatientId),
            last.TryGetValue(p.PatientId, out var v) ? v : null)).ToList();
    }

    private async Task<List<DebtRow>> DebtsAsync(CancellationToken ct)
    {
        var invoices = await db.Invoices.AsNoTracking().Where(i => i.Status == InvoiceStatus.Issued && i.IssuedAt != null)
            .Select(i => new { i.Id, i.PatientId, i.Number, i.Currency, i.Total, i.IssuedAt }).ToListAsync(ct);
        var paid = await db.Payments.AsNoTracking().GroupBy(p => new { p.InvoiceId, p.Kind })
            .Select(g => new { g.Key.InvoiceId, g.Key.Kind, Sum = g.Sum(x => x.Amount) }).ToListAsync(ct);
        var net = paid.GroupBy(p => p.InvoiceId).ToDictionary(g => g.Key, g => g.Sum(p => p.Kind == PaymentKind.Payment ? p.Sum : -p.Sum));
        return invoices.Select(i => new DebtRow(i.Id, i.PatientId, i.Number, i.Currency, i.Total - net.GetValueOrDefault(i.Id), i.IssuedAt!.Value)).ToList();
    }

    private async Task<List<BirthdayRow>> BirthdaysAsync(CancellationToken ct) =>
        await db.Patients.AsNoTracking().Where(p => !p.IsArchived && p.BirthDate != null)
            .Select(p => new BirthdayRow(p.Id, p.BirthDate!.Value)).ToListAsync(ct);

    private async Task<List<UpcomingRow>> UpcomingAsync(RuleClock time, CancellationToken ct)
    {
        var from = time.Now;
        var to = from.AddDays(CareRules.ThresholdRange(TaskKind.UnconfirmedVisit).Max + 2);
        var active = ActivePatients();
        return await db.Appointments.AsNoTracking()
            .Where(a => a.Status == AppointmentStatus.Scheduled && a.StartsAt > from && a.StartsAt < to && active.Contains(a.PatientId))
            .Select(a => new UpcomingRow(a.Id, a.PatientId, a.StartsAt, a.Status)).ToListAsync(ct);
    }

    private async Task<List<StockRow>> StockAsync(RuleClock time, CancellationToken ct)
    {
        var today = time.Today;
        var items = await db.StockItems.AsNoTracking().Where(i => !i.IsArchived).Select(i => new { i.Id, i.Name, i.Unit, i.MinLevel }).ToListAsync(ct);
        var batches = await db.StockBatches.AsNoTracking().Select(b => new { b.Id, b.ItemId, b.ExpiresOn, b.Remaining, b.CreatedAt }).ToListAsync(ct);
        var byItem = batches.ToLookup(b => b.ItemId);
        return items.Select(i => new StockRow(i.Id, i.Name, i.Unit,
            byItem[i.Id].Where(b => b.ExpiresOn == null || b.ExpiresOn >= today).Sum(b => b.Remaining),
            i.MinLevel,
            byItem[i.Id].OrderByDescending(b => b.CreatedAt).ThenByDescending(b => b.Id).Select(b => (Guid?)b.Id).FirstOrDefault())).ToList();
    }

    private async Task<List<BatchRow>> BatchesAsync(CancellationToken ct) =>
        await (from b in db.StockBatches.AsNoTracking()
               join i in db.StockItems.AsNoTracking() on b.ItemId equals i.Id
               where !i.IsArchived && b.Remaining > 0 && b.ExpiresOn != null
               select new BatchRow(b.Id, i.Name, b.BatchNumber, b.ExpiresOn, b.Remaining)).ToListAsync(ct);

    private async Task<List<FirstVisitRow>> FirstVisitsAsync(RuleClock time, CancellationToken ct)
    {
        var now = time.Now;
        var to = now.AddDays(CareRules.ThresholdRange(TaskKind.HealthMissing).Max + 2);
        var active = ActivePatients();
        var next = await db.Appointments.AsNoTracking()
            .Where(a => a.StartsAt > now && a.StartsAt < to && a.Status != AppointmentStatus.Cancelled && a.Status != AppointmentStatus.NoShow && active.Contains(a.PatientId))
            .GroupBy(a => a.PatientId).Select(g => new { PatientId = g.Key, Starts = g.Min(x => x.StartsAt) }).ToListAsync(ct);
        var ids = next.Select(x => x.PatientId).ToList();
        var visited = await LastVisitsAsync(ct);
        var health = (await db.HealthItems.AsNoTracking().Where(h => ids.Contains(h.PatientId)).Select(h => h.PatientId).Distinct().ToListAsync(ct)).ToHashSet();
        return next.Select(x => new FirstVisitRow(x.PatientId, x.Starts, visited.ContainsKey(x.PatientId), health.Contains(x.PatientId))).ToList();
    }
}
