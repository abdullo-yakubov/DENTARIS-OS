using Dentalis.Domain.Common;

namespace Dentalis.Domain.Tasks;

public enum TaskKind
{
    Manual = 0,
    Recall = 1,
    NoShow = 2,
    PlanUnaccepted = 3,
    PlanUnscheduled = 4,
    Debt = 5,
    Birthday = 6,
    UnconfirmedVisit = 7,
    LabOverdue = 8,
    EquipmentService = 9,
    LowStock = 10,
    ExpiringStock = 11,
    HealthMissing = 12,
}

public enum TaskState { Open = 0, InProgress = 1, Done = 2, Cancelled = 3 }
public enum TaskPriority { Low = 0, Normal = 1, High = 2 }
public enum TaskEventType { Created = 0, Started = 1, Completed = 2, Cancelled = 3, Reopened = 4, Snoozed = 5, Reassigned = 6, Commented = 7, AutoResolved = 8 }

/// <summary>
/// One piece of follow-up work. System tasks carry a deduplication key that is unique per organization and hold only
/// codes and parameters (the UI builds the sentence). Manual tasks carry the text a person typed. Never deleted.
/// Every change bumps <see cref="Version"/>, which is the optimistic concurrency token.
/// </summary>
public sealed class CareTask : Entity, ITenantOwned
{
    public const int MaxTitle = 200;
    public const int MaxNote = 2000;

    public Guid OrganizationId { get; set; }
    public TaskKind Kind { get; private set; }
    public string? DedupKey { get; private set; }
    public TaskState State { get; private set; }
    public TaskPriority Priority { get; private set; }
    public DateOnly DueOn { get; private set; }
    public DateOnly? SnoozedUntil { get; private set; }
    public Guid? PatientId { get; private set; }
    /// <summary>The record that caused the task (plan, invoice, visit, lab order, equipment, stock item or batch).</summary>
    public Guid? SubjectId { get; private set; }
    public Guid? AssigneeId { get; private set; }
    public string? AssigneeRole { get; private set; }
    public string? Title { get; private set; }
    public string? Note { get; private set; }
    /// <summary>A manual task that only people with clinical access may see.</summary>
    public bool Clinical { get; private set; }
    public string ParamsJson { get; private set; } = "{}";
    public Guid? CreatedById { get; private set; }
    public DateTimeOffset? ClosedAt { get; private set; }
    public Guid? ClosedById { get; private set; }
    public bool ResolvedBySystem { get; private set; }
    public int Version { get; private set; }

    public bool IsOpen => State is TaskState.Open or TaskState.InProgress;

    public static CareTask FromRule(TaskKind kind, string dedupKey, Guid? patientId, Guid? subjectId, string paramsJson,
        TaskPriority priority, DateOnly dueOn, string? assigneeRole)
    {
        if (kind == TaskKind.Manual) throw new ArgumentException("A rule cannot create a manual task.", nameof(kind));
        if (string.IsNullOrWhiteSpace(dedupKey) || dedupKey.Length > 120) throw new ArgumentException("Invalid deduplication key.", nameof(dedupKey));
        return new CareTask
        {
            Kind = kind, DedupKey = dedupKey, PatientId = patientId, SubjectId = subjectId, ParamsJson = paramsJson,
            Priority = priority, DueOn = dueOn, AssigneeRole = assigneeRole,
        };
    }

    public static CareTask CreateManual(string title, string? note, Guid? patientId, Guid? assigneeId, DateOnly dueOn,
        TaskPriority priority, bool clinical, Guid by)
    {
        if (string.IsNullOrWhiteSpace(title) || title.Trim().Length > MaxTitle) throw new ArgumentException("Title is required (max 200).", nameof(title));
        if (note is { Length: > MaxNote }) throw new ArgumentException("Note is too long (max 2000).", nameof(note));
        return new CareTask
        {
            Kind = TaskKind.Manual, Title = title.Trim(), Note = string.IsNullOrWhiteSpace(note) ? null : note.Trim(),
            PatientId = patientId, AssigneeId = assigneeId, DueOn = dueOn, Priority = priority, Clinical = clinical, CreatedById = by,
        };
    }

    public void Start()
    {
        if (State != TaskState.Open) throw new InvalidOperationException("Only an open task can be started.");
        State = TaskState.InProgress;
        Version++;
    }

    public void Complete(Guid by, DateTimeOffset at) => Close(TaskState.Done, by, at);

    public void Cancel(Guid by, DateTimeOffset at) => Close(TaskState.Cancelled, by, at);

    public void ResolveBySystem(DateTimeOffset at)
    {
        Close(TaskState.Done, null, at);
        ResolvedBySystem = true;
    }

    public void Reopen(DateOnly? dueOn = null)
    {
        if (IsOpen) throw new InvalidOperationException("The task is already open.");
        State = TaskState.Open;
        ClosedAt = null;
        ClosedById = null;
        ResolvedBySystem = false;
        SnoozedUntil = null;
        if (dueOn is { } due) DueOn = due;
        Version++;
    }

    /// <summary>Snoozing moves the due date: the task comes back as due on that day.</summary>
    public void Snooze(DateOnly until, DateOnly today)
    {
        EnsureOpen();
        if (until <= today || until > today.AddYears(1)) throw new ArgumentException("Choose a date within the next year.", nameof(until));
        SnoozedUntil = until;
        DueOn = until;
        Version++;
    }

    public void Assign(Guid? assigneeId)
    {
        EnsureOpen();
        AssigneeId = assigneeId;
        Version++;
    }

    /// <summary>Keeps the parameters of an open system task current (for example the remaining debt).</summary>
    public void Refresh(string paramsJson)
    {
        EnsureOpen();
        if (ParamsJson == paramsJson) return;
        ParamsJson = paramsJson;
        Version++;
    }

    private void Close(TaskState state, Guid? by, DateTimeOffset at)
    {
        EnsureOpen();
        State = state;
        ClosedAt = at;
        ClosedById = by;
        SnoozedUntil = null;
        Version++;
    }

    private void EnsureOpen()
    {
        if (!IsOpen) throw new InvalidOperationException("The task is already closed.");
    }
}

/// <summary>Append-only history of a task: who (null is the system), when and what.</summary>
public sealed class CareTaskEvent : Entity, ITenantOwned
{
    public const int MaxText = 1000;

    public Guid OrganizationId { get; set; }
    public Guid TaskId { get; private set; }
    public TaskEventType Type { get; private set; }
    public Guid? ActorId { get; private set; }
    public string? Text { get; private set; }

    public static CareTaskEvent Create(Guid taskId, TaskEventType type, Guid? actorId, string? text = null)
    {
        if (text is { Length: > MaxText }) throw new ArgumentException("Text is too long (max 1000).", nameof(text));
        return new CareTaskEvent { TaskId = taskId, Type = type, ActorId = actorId, Text = string.IsNullOrWhiteSpace(text) ? null : text.Trim() };
    }
}

/// <summary>Per-organization setting of one rule. Without a row the built-in default applies.</summary>
public sealed class TaskRuleSetting : Entity, ITenantOwned
{
    public Guid OrganizationId { get; set; }
    public TaskKind Kind { get; private set; }
    public bool Enabled { get; private set; }
    public int Threshold { get; private set; }
    public TaskPriority Priority { get; private set; }
    public int DueInDays { get; private set; }
    public string? AssigneeRole { get; private set; }

    public static TaskRuleSetting Create(TaskKind kind) => new() { Kind = kind };

    public void Set(bool enabled, int threshold, TaskPriority priority, int dueInDays, string? assigneeRole)
    {
        Enabled = enabled;
        Threshold = threshold;
        Priority = priority;
        DueInDays = dueInDays;
        AssigneeRole = assigneeRole;
    }
}
