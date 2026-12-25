using System.Globalization;
using Tabassum.Application.Scheduling;
using Tabassum.Domain.Clinical;
using Tabassum.Domain.Inventory;
using Tabassum.Domain.Scheduling;
using Tabassum.Domain.Security;
using Tabassum.Domain.Tasks;

namespace Tabassum.Application.Tasks;

/// <summary>A task a rule wants to exist. The same situation always produces the same <see cref="Key"/>.</summary>
public sealed record TaskDraft(TaskKind Kind, string Key, Guid? PatientId, Guid? SubjectId, IReadOnlyDictionary<string, string> Params);

public sealed record RuleConfig(TaskKind Kind, bool Enabled, int Threshold, TaskPriority Priority, int DueInDays, string? AssigneeRole);

/// <summary>"Now" for a rule run, together with the clinic time zone that decides which day it is.</summary>
public sealed record RuleClock(DateTimeOffset Now, TimeZoneInfo Zone)
{
    public DateOnly Today => ClinicTime.LocalDate(Now, Zone);
    public DateOnly Local(DateTimeOffset instant) => ClinicTime.LocalDate(instant, Zone);
}

// Input projections: only what a rule needs, so every rule is a pure function.
public sealed record VisitHistoryRow(Guid PatientId, DateTimeOffset? LastVisit, bool HasFutureVisit);
public sealed record NoShowRow(Guid AppointmentId, Guid PatientId, DateTimeOffset StartsAt, bool HasLaterVisit);
public sealed record PlanRow(Guid PlanId, Guid PatientId, PlanStatus Status, DateTimeOffset Since, int OpenItems, bool HasFutureVisit, DateTimeOffset? LastVisit);
public sealed record DebtRow(Guid InvoiceId, Guid PatientId, long Number, string Currency, decimal Outstanding, DateTimeOffset IssuedAt);
public sealed record BirthdayRow(Guid PatientId, DateOnly BirthDate);
public sealed record UpcomingRow(Guid AppointmentId, Guid PatientId, DateTimeOffset StartsAt, AppointmentStatus Status);
public sealed record LabRow(Guid OrderId, Guid PatientId, string LabName, DateOnly DueOn, LabOrderStatus Status);
public sealed record EquipmentRow(Guid EquipmentId, string Name, DateOnly? NextServiceOn, bool IsActive);
public sealed record StockRow(Guid ItemId, string Name, string Unit, decimal Usable, decimal MinLevel, Guid? LastBatchId);
public sealed record BatchRow(Guid BatchId, string ItemName, string BatchNumber, DateOnly? ExpiresOn, decimal Remaining);
public sealed record FirstVisitRow(Guid PatientId, DateTimeOffset NextStartsAt, bool HasPastVisit, bool HasHealthData);

public static class CareRules
{
    /// <summary>Which permission shows tasks of a kind. Null for manual tasks, which have their own visibility.</summary>
    public static string? PermissionFor(TaskKind kind) => kind switch
    {
        TaskKind.Recall or TaskKind.NoShow or TaskKind.Birthday or TaskKind.UnconfirmedVisit => Permissions.AppointmentsRead,
        TaskKind.PlanUnaccepted or TaskKind.PlanUnscheduled or TaskKind.HealthMissing => Permissions.ClinicalRead,
        TaskKind.Debt => Permissions.FinanceRead,
        TaskKind.LabOverdue or TaskKind.EquipmentService or TaskKind.LowStock or TaskKind.ExpiringStock => Permissions.InventoryRead,
        _ => null,
    };

    public static IReadOnlyList<RuleConfig> Defaults { get; } =
    [
        new(TaskKind.Recall, true, 6, TaskPriority.Normal, 7, RoleNames.Receptionist),
        new(TaskKind.NoShow, true, 30, TaskPriority.High, 1, RoleNames.Receptionist),
        new(TaskKind.PlanUnaccepted, true, 14, TaskPriority.Normal, 3, RoleNames.Dentist),
        new(TaskKind.PlanUnscheduled, true, 7, TaskPriority.Normal, 3, RoleNames.Dentist),
        new(TaskKind.Debt, true, 30, TaskPriority.Normal, 3, RoleNames.Administrator),
        new(TaskKind.Birthday, false, 0, TaskPriority.Low, 0, RoleNames.Receptionist),
        new(TaskKind.UnconfirmedVisit, true, 1, TaskPriority.High, 0, RoleNames.Receptionist),
        new(TaskKind.LabOverdue, true, 0, TaskPriority.High, 0, null),
        new(TaskKind.EquipmentService, true, 7, TaskPriority.Normal, 3, RoleNames.Administrator),
        new(TaskKind.LowStock, true, 0, TaskPriority.Normal, 2, RoleNames.Administrator),
        new(TaskKind.ExpiringStock, true, 30, TaskPriority.Low, 7, RoleNames.Administrator),
        new(TaskKind.HealthMissing, true, 3, TaskPriority.Normal, 0, RoleNames.Dentist),
    ];

    /// <summary>Allowed threshold range per rule; (0, 0) means the rule has no threshold.</summary>
    public static (int Min, int Max) ThresholdRange(TaskKind kind) => kind switch
    {
        TaskKind.Recall => (1, 36),
        TaskKind.NoShow => (1, 180),
        TaskKind.PlanUnaccepted or TaskKind.Debt => (1, 365),
        TaskKind.PlanUnscheduled or TaskKind.LabOverdue => (0, 180),
        TaskKind.Birthday or TaskKind.HealthMissing => (0, 30),
        TaskKind.UnconfirmedVisit => (1, 7),
        TaskKind.EquipmentService or TaskKind.ExpiringStock => (0, 180),
        _ => (0, 0),
    };

    /// <summary>The last visit is at least <paramref name="months"/> months old and nothing is booked.</summary>
    public static IEnumerable<TaskDraft> Recall(IEnumerable<VisitHistoryRow> rows, RuleClock clock, int months)
    {
        var limit = clock.Today.AddMonths(-months);
        foreach (var r in rows)
        {
            if (r.HasFutureVisit || r.LastVisit is not { } last) continue;
            var day = clock.Local(last);
            if (day > limit) continue;
            yield return new(TaskKind.Recall, $"recall:{r.PatientId:N}:{Compact(day)}", r.PatientId, null, P(("lastVisit", Iso(day))));
        }
    }

    /// <summary>A missed visit of the last <paramref name="days"/> days that was not followed by another booking.</summary>
    public static IEnumerable<TaskDraft> NoShow(IEnumerable<NoShowRow> rows, RuleClock clock, int days, IReadOnlySet<Guid>? alreadyOpen = null)
    {
        var from = clock.Today.AddDays(-days);
        foreach (var r in rows)
        {
            var day = clock.Local(r.StartsAt);
            // The window limits what is newly raised; an open follow-up never disappears just because it got old.
            if (r.HasLaterVisit || r.StartsAt > clock.Now || (day < from && alreadyOpen?.Contains(r.AppointmentId) != true)) continue;
            yield return new(TaskKind.NoShow, $"noshow:{r.AppointmentId:N}", r.PatientId, r.AppointmentId, P(("date", Iso(day))));
        }
    }

    public static IEnumerable<TaskDraft> PlanUnaccepted(IEnumerable<PlanRow> rows, RuleClock clock, int days)
    {
        var limit = clock.Today.AddDays(-days);
        foreach (var r in rows)
        {
            var day = clock.Local(r.Since);
            if (r.Status != PlanStatus.Proposed || day > limit) continue;
            yield return new(TaskKind.PlanUnaccepted, $"plan-open:{r.PlanId:N}", r.PatientId, r.PlanId, P(("since", Iso(day))));
        }
    }

    public static IEnumerable<TaskDraft> PlanUnscheduled(IEnumerable<PlanRow> rows, RuleClock clock, int graceDays)
    {
        var limit = clock.Today.AddDays(-graceDays);
        foreach (var r in rows)
        {
            if (r.Status != PlanStatus.Accepted || r.OpenItems <= 0 || r.HasFutureVisit || clock.Local(r.Since) > limit) continue;
            var last = r.LastVisit is { } v ? Compact(clock.Local(v)) : "none";
            yield return new(TaskKind.PlanUnscheduled, $"plan-unscheduled:{r.PlanId:N}:{last}", r.PatientId, r.PlanId, P(("count", Number(r.OpenItems))));
        }
    }

    public static IEnumerable<TaskDraft> Debt(IEnumerable<DebtRow> rows, RuleClock clock, int days)
    {
        var limit = clock.Today.AddDays(-days);
        foreach (var r in rows)
        {
            var day = clock.Local(r.IssuedAt);
            if (r.Outstanding <= 0 || day > limit) continue;
            yield return new(TaskKind.Debt, $"debt:{r.InvoiceId:N}", r.PatientId, r.InvoiceId,
                P(("number", Number(r.Number)), ("amount", r.Outstanding.ToString("0.00", CultureInfo.InvariantCulture)), ("currency", r.Currency), ("since", Iso(day))));
        }
    }

    /// <summary>Birthdays from today up to <paramref name="daysAhead"/> days ahead. 29 February falls on 28 in common years.</summary>
    public static IEnumerable<TaskDraft> Birthday(IEnumerable<BirthdayRow> rows, RuleClock clock, int daysAhead)
    {
        var today = clock.Today;
        foreach (var r in rows)
        {
            var next = BirthdayIn(r.BirthDate, today.Year);
            if (next < today) next = BirthdayIn(r.BirthDate, today.Year + 1);
            if (next > today.AddDays(daysAhead)) continue;
            yield return new(TaskKind.Birthday, $"birthday:{r.PatientId:N}:{next.Year}", r.PatientId, null, P(("date", Iso(next))));
        }
    }

    /// <summary>Visits still unconfirmed on the coming days (tomorrow by default).</summary>
    public static IEnumerable<TaskDraft> UnconfirmedVisit(IEnumerable<UpcomingRow> rows, RuleClock clock, int daysAhead)
    {
        var today = clock.Today;
        foreach (var r in rows)
        {
            var day = clock.Local(r.StartsAt);
            if (r.Status != AppointmentStatus.Scheduled || day <= today || day > today.AddDays(daysAhead)) continue;
            yield return new(TaskKind.UnconfirmedVisit, $"confirm:{r.AppointmentId:N}:{Compact(day)}", r.PatientId, r.AppointmentId,
                P(("date", Iso(day)), ("time", TimeZoneInfo.ConvertTime(r.StartsAt, clock.Zone).ToString("HH:mm", CultureInfo.InvariantCulture))));
        }
    }

    public static IEnumerable<TaskDraft> LabOverdue(IEnumerable<LabRow> rows, RuleClock clock, int graceDays)
    {
        var limit = clock.Today.AddDays(-graceDays);
        foreach (var r in rows)
        {
            if (r.Status != LabOrderStatus.Sent || r.DueOn >= limit) continue;
            yield return new(TaskKind.LabOverdue, $"lab:{r.OrderId:N}", r.PatientId, r.OrderId, P(("lab", r.LabName), ("due", Iso(r.DueOn))));
        }
    }

    public static IEnumerable<TaskDraft> EquipmentService(IEnumerable<EquipmentRow> rows, RuleClock clock, int daysAhead)
    {
        var limit = clock.Today.AddDays(daysAhead);
        foreach (var r in rows)
        {
            if (!r.IsActive || r.NextServiceOn is not { } next || next > limit) continue;
            yield return new(TaskKind.EquipmentService, $"service:{r.EquipmentId:N}:{Compact(next)}", null, r.EquipmentId, P(("name", r.Name), ("due", Iso(next))));
        }
    }

    public static IEnumerable<TaskDraft> LowStock(IEnumerable<StockRow> rows)
    {
        foreach (var r in rows)
        {
            if (r.MinLevel <= 0 || r.Usable >= r.MinLevel) continue;
            // A new receipt starts a new shortage: closing the old task by hand must not silence the next one.
            var receipt = r.LastBatchId is { } b ? b.ToString("N") : "none";
            yield return new(TaskKind.LowStock, $"low:{r.ItemId:N}:{receipt}", null, r.ItemId,
                P(("name", r.Name), ("unit", r.Unit), ("onHand", Quantity(r.Usable)), ("min", Quantity(r.MinLevel))));
        }
    }

    public static IEnumerable<TaskDraft> ExpiringStock(IEnumerable<BatchRow> rows, RuleClock clock, int daysAhead)
    {
        var limit = clock.Today.AddDays(daysAhead);
        foreach (var r in rows)
        {
            if (r.Remaining <= 0 || r.ExpiresOn is not { } expires || expires > limit) continue;
            yield return new(TaskKind.ExpiringStock, $"expiry:{r.BatchId:N}", null, r.BatchId,
                P(("name", r.ItemName), ("batch", r.BatchNumber), ("expires", Iso(expires))));
        }
    }

    /// <summary>A first visit is coming and there is no health history at all.</summary>
    public static IEnumerable<TaskDraft> HealthMissing(IEnumerable<FirstVisitRow> rows, RuleClock clock, int daysAhead)
    {
        var limit = clock.Today.AddDays(daysAhead);
        foreach (var r in rows)
        {
            var day = clock.Local(r.NextStartsAt);
            if (r.HasPastVisit || r.HasHealthData || r.NextStartsAt <= clock.Now || day > limit) continue;
            yield return new(TaskKind.HealthMissing, $"health:{r.PatientId:N}", r.PatientId, null, P(("date", Iso(day))));
        }
    }

    private static DateOnly BirthdayIn(DateOnly birth, int year) => new(year, birth.Month, Math.Min(birth.Day, DateTime.DaysInMonth(year, birth.Month)));
    private static string Iso(DateOnly d) => d.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
    private static string Compact(DateOnly d) => d.ToString("yyyyMMdd", CultureInfo.InvariantCulture);
    private static string Number(long n) => n.ToString(CultureInfo.InvariantCulture);
    private static string Quantity(decimal q) => q.ToString("0.###", CultureInfo.InvariantCulture);
    private static Dictionary<string, string> P(params (string Key, string Value)[] items) => items.ToDictionary(x => x.Key, x => x.Value);
}
