using System.Text.Json;
using Dentalis.Application.Abstractions;
using Dentalis.Application.Scheduling;
using Dentalis.Application.Tasks;
using Dentalis.Contracts;
using Dentalis.Domain.Security;
using Dentalis.Domain.Tasks;
using Microsoft.EntityFrameworkCore;

namespace Dentalis.Application.Services;

/// <summary>Who is looking. Built from the signed-in principal by the endpoint, never from client input.</summary>
public sealed record TaskViewer(Guid UserId, IReadOnlySet<string> Permissions, IReadOnlyList<string> Roles)
{
    public bool Can(string permission) => Permissions.Contains(permission);
}

public sealed record CareTaskQuery(string? View, bool Mine, string? Kind, Guid? AssigneeId, Guid? PatientId, int? Take);

/// <summary>
/// The work desk. Every read starts from <see cref="Visible"/>, so lists, counts and single tasks follow the same rule.
/// </summary>
public sealed class CareTaskService(IAppDbContext db, ITenantContext tenant, IUserDirectory users, IAuditWriter audit, TimeProvider clock, CareTaskEngine engine)
{
    private const int BulkLimit = 100;

    private IQueryable<CareTask> Visible(TaskViewer v)
    {
        var kinds = Enum.GetValues<TaskKind>().Where(k => CareRules.PermissionFor(k) is { } p && v.Can(p)).ToList();
        var clinical = v.Can(Permissions.ClinicalRead);
        var manage = v.Can(Permissions.UsersManage);
        var me = v.UserId;
        return db.CareTasks.Where(t => kinds.Contains(t.Kind)
            || (t.Kind == TaskKind.Manual && (!t.Clinical || clinical) && (manage || t.CreatedById == me || t.AssigneeId == me)));
    }

    public async Task<CareTaskListDto> ListAsync(TaskViewer v, CareTaskQuery q, CancellationToken ct)
    {
        var today = await db.TodayAsync(clock, ct);
        var scope = Visible(v).AsNoTracking();
        if (q.Mine)
        {
            var me = v.UserId;
            var roles = v.Roles.ToList();
            scope = scope.Where(t => t.AssigneeId == me || (t.AssigneeId == null && t.AssigneeRole != null && roles.Contains(t.AssigneeRole)));
        }
        if (q.AssigneeId is { } assignee) scope = scope.Where(t => t.AssigneeId == assignee);
        if (q.PatientId is { } patient) scope = scope.Where(t => t.PatientId == patient);
        var kinds = await scope.Where(t => t.State == TaskState.Open || t.State == TaskState.InProgress).Select(t => t.Kind).Distinct().ToListAsync(ct);
        if (!string.IsNullOrEmpty(q.Kind))
        {
            var kind = Parse<TaskKind>(q.Kind, "kind");
            scope = scope.Where(t => t.Kind == kind);
        }

        var open = scope.Where(t => t.State == TaskState.Open || t.State == TaskState.InProgress);
        var overdue = open.Where(t => t.DueOn < today);
        var due = open.Where(t => t.DueOn == today);
        var upcoming = open.Where(t => t.DueOn > today && (t.SnoozedUntil == null || t.SnoozedUntil <= today));
        var snoozed = open.Where(t => t.SnoozedUntil != null && t.SnoozedUntil > today);
        var counts = new CareTaskCountsDto(await due.CountAsync(ct), await overdue.CountAsync(ct), await upcoming.CountAsync(ct), await snoozed.CountAsync(ct));

        var view = q.View ?? "today";
        var selected = view switch
        {
            "today" => due.OrderByDescending(t => t.Priority).ThenBy(t => t.CreatedAt),
            "overdue" => overdue.OrderByDescending(t => t.Priority).ThenBy(t => t.DueOn),
            "upcoming" => upcoming.OrderBy(t => t.DueOn).ThenByDescending(t => t.Priority),
            "snoozed" => snoozed.OrderBy(t => t.DueOn).ThenByDescending(t => t.Priority),
            "open" => open.OrderBy(t => t.DueOn).ThenByDescending(t => t.Priority),
            "done" => scope.Where(t => t.State == TaskState.Done || t.State == TaskState.Cancelled).OrderByDescending(t => t.ClosedAt),
            _ => throw Invalid("view", "Invalid value."),
        };
        var total = await selected.CountAsync(ct);
        var rows = await selected.Take(Math.Clamp(q.Take ?? 100, 1, 300)).ToListAsync(ct);
        return new CareTaskListDto(await MapAsync(rows, ct), counts, kinds.Order().Select(k => k.ToString()).ToList(), total);
    }

    public async Task<CareTaskBadgeDto> BadgeAsync(TaskViewer v, CancellationToken ct)
    {
        var today = await db.TodayAsync(clock, ct);
        var open = Visible(v).Where(t => (t.State == TaskState.Open || t.State == TaskState.InProgress) && t.DueOn <= today);
        var overdue = await open.CountAsync(t => t.DueOn < today, ct);
        var all = await open.CountAsync(ct);
        return new CareTaskBadgeDto(all, overdue, all - overdue);
    }

    public async Task<CareTaskDetailDto> GetAsync(TaskViewer v, Guid id, CancellationToken ct)
    {
        var task = await Visible(v).AsNoTracking().SingleOrDefaultAsync(t => t.Id == id, ct) ?? throw new NotFoundException();
        var events = await db.CareTaskEvents.AsNoTracking().Where(e => e.TaskId == id).OrderBy(e => e.CreatedAt).ThenBy(e => e.Id).ToListAsync(ct);
        var names = await NamesAsync(ct);
        var history = events.Select(e => new CareTaskEventDto(e.Id, e.Type.ToString(), e.ActorId,
            e.ActorId is { } a ? names.GetValueOrDefault(a) : null, e.CreatedAt, e.Text)).ToList();
        return new CareTaskDetailDto((await MapAsync([task], ct))[0], history);
    }

    public async Task<IReadOnlyList<CareAssigneeDto>> AssigneesAsync(CancellationToken ct) =>
        (await users.ListAsync(tenant.RequireOrganization(), ct)).Where(u => u.IsActive)
            .OrderBy(u => u.FullName).Select(u => new CareAssigneeDto(u.Id, u.FullName)).ToList();

    public async Task<CareTaskDto> CreateAsync(TaskViewer v, CareTaskInput r, CancellationToken ct)
    {
        new Validator().Required(r.Title, nameof(r.Title), CareTask.MaxTitle)
            .Check(r.Note is null || r.Note.Length <= CareTask.MaxNote, nameof(r.Note), "Too long.").ThrowIfInvalid();
        if (r.Clinical && !v.Can(Permissions.ClinicalRead)) throw new ForbiddenException("Clinical tasks require clinical access.");
        if (r.PatientId is { } patient && !await db.Patients.AnyAsync(p => p.Id == patient && !p.IsArchived, ct))
            throw Invalid(nameof(r.PatientId), "Patient not found.");
        var today = await db.TodayAsync(clock, ct);
        var due = r.DueOn ?? today;
        if (due < today || due > today.AddYears(2)) throw Invalid(nameof(r.DueOn), "Choose today or a date within two years.");
        var priority = string.IsNullOrEmpty(r.Priority) ? TaskPriority.Normal : Parse<TaskPriority>(r.Priority, nameof(r.Priority));
        if (r.AssigneeId is { } assignee) await EnsureAssignableAsync(assignee, TaskKind.Manual, r.Clinical, ct);

        var task = CareTask.CreateManual(r.Title, r.Note, r.PatientId, r.AssigneeId, due, priority, r.Clinical, v.UserId);
        db.CareTasks.Add(task);
        db.CareTaskEvents.Add(CareTaskEvent.Create(task.Id, TaskEventType.Created, v.UserId));
        audit.Record("task.created", nameof(CareTask), task.Id.ToString());
        await db.SaveChangesAsync(ct);
        return (await MapAsync([task], ct))[0];
    }

    public Task<CareTaskDto> StartAsync(TaskViewer v, Guid id, CareTaskVersionRequest r, CancellationToken ct) =>
        ChangeAsync(v, id, r.Version, TaskEventType.Started, r.Comment, (t, _) => t.Start(), ct);

    public Task<CareTaskDto> CompleteAsync(TaskViewer v, Guid id, CareTaskVersionRequest r, CancellationToken ct) =>
        ChangeAsync(v, id, r.Version, TaskEventType.Completed, r.Comment, (t, _) => t.Complete(v.UserId, clock.GetUtcNow()), ct);

    public Task<CareTaskDto> CancelAsync(TaskViewer v, Guid id, CareTaskVersionRequest r, CancellationToken ct) =>
        ChangeAsync(v, id, r.Version, TaskEventType.Cancelled, r.Comment, (t, _) => t.Cancel(v.UserId, clock.GetUtcNow()), ct);

    public Task<CareTaskDto> ReopenAsync(TaskViewer v, Guid id, CareTaskVersionRequest r, CancellationToken ct) =>
        ChangeAsync(v, id, r.Version, TaskEventType.Reopened, r.Comment, (t, today) => t.Reopen(t.DueOn < today ? today : null), ct);

    public Task<CareTaskDto> SnoozeAsync(TaskViewer v, Guid id, CareTaskSnoozeRequest r, CancellationToken ct) =>
        ChangeAsync(v, id, r.Version, TaskEventType.Snoozed, IsoDate(r.Until), (t, today) => t.Snooze(r.Until, today), ct);

    public async Task<CareTaskDto> AssignAsync(TaskViewer v, Guid id, CareTaskAssignRequest r, CancellationToken ct)
    {
        var task = await Visible(v).AsNoTracking().SingleOrDefaultAsync(t => t.Id == id, ct) ?? throw new NotFoundException();
        string? name = null;
        if (r.AssigneeId is { } assignee) name = await EnsureAssignableAsync(assignee, task.Kind, task.Clinical, ct);
        return await ChangeAsync(v, id, r.Version, TaskEventType.Reassigned, name, (t, _) => t.Assign(r.AssigneeId), ct);
    }

    public async Task CommentAsync(TaskViewer v, Guid id, CareTaskCommentRequest r, CancellationToken ct)
    {
        new Validator().Required(r.Text, nameof(r.Text), CareTaskEvent.MaxText).ThrowIfInvalid();
        if (!await Visible(v).AnyAsync(t => t.Id == id, ct)) throw new NotFoundException();
        db.CareTaskEvents.Add(CareTaskEvent.Create(id, TaskEventType.Commented, v.UserId, r.Text));
        await db.SaveChangesAsync(ct);
    }

    /// <summary>All or nothing: one stale or invisible task rejects the whole batch.</summary>
    public async Task<CareTaskBulkResult> BulkAsync(TaskViewer v, CareTaskBulkRequest r, CancellationToken ct)
    {
        new Validator().Check(r.Items is { Count: > 0 and <= BulkLimit }, nameof(r.Items), "Select from 1 to 100 tasks.")
            .Check(r.Action is "done" or "snooze", nameof(r.Action), "Invalid value.")
            .Check(r.Action != "snooze" || r.Until is not null, nameof(r.Until), "A date is required.").ThrowIfInvalid();
        var refs = r.Items.DistinctBy(x => x.Id).ToDictionary(x => x.Id, x => x.Version);
        var ids = refs.Keys.ToList();
        var tasks = await Visible(v).Where(t => ids.Contains(t.Id)).ToListAsync(ct);
        if (tasks.Count != ids.Count) throw new NotFoundException();
        var today = await db.TodayAsync(clock, ct);
        foreach (var task in tasks)
        {
            EnsureCurrent(task, refs[task.Id]);
            if (r.Action == "done")
            {
                Apply(() => task.Complete(v.UserId, clock.GetUtcNow()));
                db.CareTaskEvents.Add(CareTaskEvent.Create(task.Id, TaskEventType.Completed, v.UserId));
                audit.Record("task.completed", nameof(CareTask), task.Id.ToString());
            }
            else
            {
                Apply(() => task.Snooze(r.Until!.Value, today));
                db.CareTaskEvents.Add(CareTaskEvent.Create(task.Id, TaskEventType.Snoozed, v.UserId, IsoDate(r.Until!.Value)));
                audit.Record("task.snoozed", nameof(CareTask), task.Id.ToString());
            }
        }
        await db.SaveChangesAsync(ct);
        return new CareTaskBulkResult(tasks.Count);
    }

    // ---------- rules ----------

    public async Task<IReadOnlyList<CareRuleDto>> RulesAsync(CancellationToken ct) =>
        (await CareTaskEngine.ConfigsAsync(db, ct)).Select(MapRule).ToList();

    public async Task<CareRuleDto> SaveRuleAsync(string kindName, CareRuleInput r, CancellationToken ct)
    {
        var kind = RuleKind(kindName);
        var (min, max) = CareRules.ThresholdRange(kind);
        var priority = Parse<TaskPriority>(r.Priority, nameof(r.Priority));
        new Validator()
            .Check(r.Threshold >= min && r.Threshold <= max, nameof(r.Threshold), $"Allowed range: {min}–{max}.")
            .Check(r.DueInDays is >= 0 and <= 60, nameof(r.DueInDays), "Allowed range: 0–60.")
            .Check(string.IsNullOrEmpty(r.AssigneeRole) || RoleNames.All.Contains(r.AssigneeRole), nameof(r.AssigneeRole), "Invalid value.")
            .ThrowIfInvalid();
        var setting = await db.TaskRuleSettings.SingleOrDefaultAsync(s => s.Kind == kind, ct);
        if (setting is null)
        {
            setting = TaskRuleSetting.Create(kind);
            db.TaskRuleSettings.Add(setting);
        }
        setting.Set(r.Enabled, r.Threshold, priority, r.DueInDays, string.IsNullOrEmpty(r.AssigneeRole) ? null : r.AssigneeRole);
        audit.Record("task.rule.updated", nameof(TaskRuleSetting), kind.ToString());
        await db.SaveChangesAsync(ct);
        return MapRule(new RuleConfig(kind, setting.Enabled, setting.Threshold, setting.Priority, setting.DueInDays, setting.AssigneeRole));
    }

    public async Task<CareRunResultDto> PreviewAsync(TaskViewer v, CareRulePreviewRequest r, CancellationToken ct)
    {
        var configs = (await CareTaskEngine.ConfigsAsync(db, ct)).ToDictionary(c => c.Kind);
        foreach (var o in r.Rules ?? [])
        {
            var kind = RuleKind(o.Kind);
            var (min, max) = CareRules.ThresholdRange(kind);
            if (o.Threshold < min || o.Threshold > max) throw Invalid(nameof(o.Threshold), $"Allowed range: {min}–{max}.");
            configs[kind] = configs[kind] with { Enabled = o.Enabled, Threshold = o.Threshold };
        }
        return Filter(v, await engine.PreviewAsync(configs.Values.ToList(), ct));
    }

    public async Task<CareRunResultDto> RunAsync(TaskViewer v, CancellationToken ct)
    {
        var org = tenant.RequireOrganization();
        var result = await engine.RunAsync(org, ct);
        audit.Record("task.rules.run", "Organization", org.ToString());
        await db.SaveChangesAsync(ct);
        return Filter(v, result);
    }

    // ---------- helpers ----------

    private static CareRunResultDto Filter(TaskViewer v, IReadOnlyList<KindCount> rows) =>
        new(rows.Select(c => CareRules.PermissionFor(c.Kind) is { } p && v.Can(p)
            ? new CareRunRowDto(c.Kind.ToString(), c.Created, c.Resolved)
            : new CareRunRowDto(c.Kind.ToString(), null, null)).ToList());

    private static CareRuleDto MapRule(RuleConfig c)
    {
        var (min, max) = CareRules.ThresholdRange(c.Kind);
        return new CareRuleDto(c.Kind.ToString(), c.Enabled, c.Threshold, min, max, c.Priority.ToString(), c.DueInDays, c.AssigneeRole);
    }

    private static TaskKind RuleKind(string name)
    {
        var kind = Parse<TaskKind>(name, "kind");
        return kind == TaskKind.Manual ? throw Invalid("kind", "Invalid value.") : kind;
    }

    private async Task<CareTaskDto> ChangeAsync(TaskViewer v, Guid id, int version, TaskEventType type, string? text,
        Action<CareTask, DateOnly> change, CancellationToken ct)
    {
        if (text is { Length: > CareTaskEvent.MaxText }) throw Invalid("comment", "Too long.");
        var task = await Visible(v).SingleOrDefaultAsync(t => t.Id == id, ct) ?? throw new NotFoundException();
        EnsureCurrent(task, version);
        var today = await db.TodayAsync(clock, ct);
        Apply(() => change(task, today));
        db.CareTaskEvents.Add(CareTaskEvent.Create(task.Id, type, v.UserId, text));
        audit.Record($"task.{type.ToString().ToLowerInvariant()}", nameof(CareTask), task.Id.ToString());
        await db.SaveChangesAsync(ct);
        return (await MapAsync([task], ct))[0];
    }

    /// <summary>The assignee must be an active colleague who is allowed to see this task. Returns the name.</summary>
    private async Task<string> EnsureAssignableAsync(Guid assigneeId, TaskKind kind, bool clinical, CancellationToken ct)
    {
        var user = (await users.ListAsync(tenant.RequireOrganization(), ct)).FirstOrDefault(u => u.Id == assigneeId && u.IsActive)
            ?? throw Invalid("assigneeId", "Person not found.");
        var permissions = Permissions.ForRoles(user.Roles);
        var needed = clinical ? Permissions.ClinicalRead : CareRules.PermissionFor(kind);
        if (needed is not null && !permissions.Contains(needed))
            throw new ConflictException("This person is not allowed to see this task.", "tasks.assignee_no_access");
        return user.FullName;
    }

    private async Task<Dictionary<Guid, string>> NamesAsync(CancellationToken ct) =>
        (await users.ListAsync(tenant.RequireOrganization(), ct)).ToDictionary(u => u.Id, u => u.FullName);

    private async Task<IReadOnlyList<CareTaskDto>> MapAsync(IReadOnlyList<CareTask> rows, CancellationToken ct)
    {
        var ids = rows.Where(t => t.PatientId != null).Select(t => t.PatientId!.Value).Distinct().ToList();
        var patients = await db.Patients.AsNoTracking().Where(p => ids.Contains(p.Id))
            .Select(p => new { p.Id, p.LastName, p.FirstName, p.Phone }).ToDictionaryAsync(p => p.Id, ct);
        var names = await NamesAsync(ct);
        return rows.Select(t =>
        {
            var p = t.PatientId is { } pid ? patients.GetValueOrDefault(pid) : null;
            return new CareTaskDto(t.Id, t.Kind.ToString(), t.State.ToString(), t.Priority.ToString(), t.DueOn, t.SnoozedUntil,
                t.PatientId, p is null ? null : $"{p.LastName} {p.FirstName}", p?.Phone, t.SubjectId,
                t.AssigneeId, t.AssigneeId is { } a ? names.GetValueOrDefault(a) : null, t.AssigneeRole,
                t.Title, t.Note, t.Clinical, JsonSerializer.Deserialize<Dictionary<string, string>>(t.ParamsJson) ?? [],
                t.ResolvedBySystem, t.ClosedAt, t.CreatedAt, t.Version);
        }).ToList();
    }

    private static void EnsureCurrent(CareTask task, int version)
    {
        if (task.Version != version) throw new ConflictException("The task was changed by someone else.", "tasks.stale");
    }

    private static void Apply(Action change)
    {
        try { change(); }
        catch (InvalidOperationException e) { throw new ConflictException(e.Message, "tasks.state"); }
        catch (ArgumentException e) { throw Invalid("until", e.Message); }
    }

    private static string IsoDate(DateOnly d) => d.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture);

    private static T Parse<T>(string? value, string field) where T : struct, Enum =>
        Enum.TryParse<T>(value, true, out var parsed) && Enum.IsDefined(parsed) ? parsed : throw Invalid(field, "Invalid value.");

    private static ValidationFailedException Invalid(string field, string message) => new(new Dictionary<string, string[]> { [field] = [message] });
}
