using System.Globalization;
using Dentalis.Application.Abstractions;
using Dentalis.Application.Inventory;
using Dentalis.Application.Reports;
using Dentalis.Application.Scheduling;
using Dentalis.Contracts;
using Dentalis.Domain.Clinical;
using Dentalis.Domain.Finance;
using Dentalis.Domain.Scheduling;
using Dentalis.Domain.Security;
using Microsoft.EntityFrameworkCore;

namespace Dentalis.Application.Services;

/// <summary>
/// The report engine (FIN-001, DIST-003, INT-001). Every report is built into the same shape, which the screen,
/// print and XLSX export render. Periods are clinic-local days; tenant isolation comes from the global query filters.
/// </summary>
public sealed class ReportService(IAppDbContext db, IUserDirectory directory, ITenantContext tenant, IAuditWriter audit, TimeProvider clock)
{
    private const int ScreenRows = 500;
    private const int ExportRows = 20_000;
    private const int MaxPeriodDays = 731;
    private const int MaxVisits = 100_000;
    private const int DefaultRecallMonths = 6;
    private static readonly TimeSpan ArrivalGrace = TimeSpan.FromMinutes(5);
    private static readonly TimeSpan StartGrace = TimeSpan.FromMinutes(10);

    private sealed record Context(string Lang, TimeZoneInfo Zone, DateOnly Today, string Currency, ReportParams Params,
        IReadOnlySet<string> Permissions, int RowLimit)
    {
        public string L(string key) => ReportLabels.Get(key, Lang);
    }

    public IReadOnlyList<ReportCatalogItemDto> Catalog(IReadOnlySet<string> permissions) =>
        ReportCatalog.All.Where(r => permissions.Contains(r.Permission))
            .Select(r => new ReportCatalogItemDto(r.Key, r.Group, r.Filters)).ToList();

    public Task<ReportDto> BuildAsync(string key, ReportParams p, IReadOnlySet<string> permissions, CancellationToken ct) =>
        BuildAsync(key, p, permissions, ScreenRows, ct);

    /// <summary>XLSX of the same report. The export is audited before the file is handed out.</summary>
    public async Task<byte[]> ExportAsync(string key, ReportParams p, IReadOnlySet<string> permissions, CancellationToken ct)
    {
        var report = await BuildAsync(key, p, permissions, ExportRows, ct);
        var bytes = ReportWorkbook.Render(report, ReportLabels.Language(p.Lang));
        audit.Record("reports.exported", "Report", report.Key);
        await db.SaveChangesAsync(ct);
        return bytes;
    }

    private async Task<ReportDto> BuildAsync(string key, ReportParams p, IReadOnlySet<string> permissions, int rowLimit, CancellationToken ct)
    {
        var definition = ReportCatalog.Find(key);
        if (!permissions.Contains(definition.Permission)) throw new ForbiddenException();

        var zone = await db.ZoneAsync(ct);
        var currency = await db.Organizations.AsNoTracking().Select(o => o.CurrencyCode).SingleAsync(ct);
        var c = new Context(ReportLabels.Language(p.Lang), zone, ClinicTime.LocalDate(clock.GetUtcNow(), zone), currency, p, permissions, rowLimit);
        return definition.Key switch
        {
            ReportCatalog.Debts => await DebtsAsync(c, ct),
            ReportCatalog.Receipts => await ReceiptsAsync(c, ct),
            ReportCatalog.Revenue => await RevenueAsync(c, ct),
            ReportCatalog.Patients => await PatientsAsync(c, ct),
            ReportCatalog.Schedule => await ScheduleAsync(c, ct),
            ReportCatalog.Funnel => await FunnelAsync(c, ct),
            ReportCatalog.Stock => await StockAsync(c, ct),
            _ => throw new NotFoundException(),
        };
    }

    // ---- Debts ageing ----

    private async Task<ReportDto> DebtsAsync(Context c, CancellationToken ct)
    {
        var asOf = c.Params.AsOf ?? c.Today;
        new Validator().Check(asOf.Year >= 2000 && asOf <= c.Today, nameof(c.Params.AsOf), "The date cannot be in the future.").ThrowIfInvalid();
        var end = ClinicTime.CalendarDay(asOf, c.Zone).End;

        // The ledger as it stood at the end of that day.
        var open = await db.Invoices.AsNoTracking()
            .Where(i => i.IssuedAt != null && i.IssuedAt < end && (i.VoidedAt == null || i.VoidedAt >= end))
            .Select(i => new
            {
                i.PatientId,
                i.IssuedAt,
                Balance = i.Total - db.Payments.Where(x => x.InvoiceId == i.Id && x.CreatedAt < end)
                    .Sum(x => x.Kind == PaymentKind.Payment ? x.Amount : -x.Amount),
            })
            .Where(x => x.Balance > 0)
            .ToListAsync(ct);
        var aged = ReportMath.Age(open.Select(x => (x.PatientId, ClinicTime.LocalDate(x.IssuedAt!.Value, c.Zone), x.Balance)), asOf);

        var contacts = c.Permissions.Contains(Permissions.PatientsRead);
        var ordered = aged.OrderByDescending(x => x.Value.Sum()).ThenBy(x => x.Key).ToList();
        var shownIds = ordered.Take(c.RowLimit).Select(x => x.Key).ToList();
        var patients = await db.Patients.AsNoTracking().Where(x => shownIds.Contains(x.Id))
            .Select(x => new { x.Id, x.Number, x.LastName, x.FirstName, x.MiddleName, x.Phone })
            .ToDictionaryAsync(x => x.Id, ct);

        var columns = new List<(string Key, string Type)> { ("patientNumber", "int") };
        if (contacts) columns.AddRange([("patient", "text"), ("phone", "text")]);
        var lead = columns.Count;
        columns.AddRange([("current", "money"), ("d1to30", "money"), ("d31to60", "money"), ("d61to90", "money"), ("over90", "money"), ("total", "money")]);

        var rows = shownIds.Select(id =>
        {
            var patient = patients.GetValueOrDefault(id);
            var row = new List<object?> { patient?.Number };
            if (contacts) row.AddRange([Name(patient?.LastName, patient?.FirstName, patient?.MiddleName), patient?.Phone]);
            row.AddRange(aged[id].Select(v => (object?)v));
            row.Add(aged[id].Sum());
            return row.ToArray();
        }).ToList();

        var sums = Enumerable.Range(0, ReportMath.AgeBucketCount).Select(b => aged.Values.Sum(v => v[b])).ToArray();
        var total = sums.Sum();
        var totals = new object?[columns.Count];
        totals[0] = null;
        for (var b = 0; b < sums.Length; b++) totals[lead + b] = sums[b];
        totals[^1] = total;

        var kpis = new[]
        {
            Kpi(c, "debt", total, "money"),
            Kpi(c, "debtors", aged.Count, "int"),
            Kpi(c, "openInvoices", open.Count, "int"),
            Kpi(c, "overdue90", sums[(int)AgeBucket.Over90], "money"),
        };
        var chart = new ReportChartDto(c.L("chart.debts"),
            [c.L("col.current"), c.L("col.d1to30"), c.L("col.d31to60"), c.L("col.d61to90"), c.L("col.over90")], sums);
        return Report(c, ReportCatalog.Debts, null, asOf, kpis, chart, [Table(c, "debts", columns, rows, totals, ordered.Count)]);
    }

    // ---- Money received ----

    private async Task<ReportDto> ReceiptsAsync(Context c, CancellationToken ct)
    {
        var period = Period(c);
        var groupBy = c.Params.GroupBy ?? "day";
        new Validator().Check(groupBy is "day" or "week" or "month", nameof(c.Params.GroupBy), "Use day, week or month.").ThrowIfInvalid();
        var previous = period.Previous();
        var start = previous.Window(c.Zone).Start;
        var end = period.Window(c.Zone).End;

        var groups = await db.Payments.AsNoTracking().Where(x => x.CreatedAt >= start && x.CreatedAt < end)
            .GroupBy(x => new { x.CreatedAt.Year, x.CreatedAt.Month, x.CreatedAt.Day, x.CreatedAt.Hour, Quarter = x.CreatedAt.Minute / 15, x.Kind, x.Method })
            .Select(g => new { g.Key, Amount = g.Sum(x => x.Amount), Count = g.Count() })
            .ToListAsync(ct);
        var moves = groups.Select(g => new
        {
            Date = ClinicTime.LocalDate(ReportMath.Instant(g.Key.Year, g.Key.Month, g.Key.Day, g.Key.Hour, g.Key.Quarter), c.Zone),
            g.Key.Method,
            Received = g.Key.Kind == PaymentKind.Payment ? g.Amount : 0m,
            Refunded = g.Key.Kind == PaymentKind.Reversal ? g.Amount : 0m,
            Payments = g.Key.Kind == PaymentKind.Payment ? g.Count : 0,
        }).ToList();
        var current = moves.Where(m => period.Contains(m.Date)).ToList();
        var before = moves.Where(m => previous.Contains(m.Date)).ToList();

        var byBucket = current.ToLookup(m => ReportMath.BucketStart(m.Date, groupBy));
        var rows = new List<object?[]>();
        var labels = new List<string>();
        var nets = new List<decimal>();
        foreach (var bucket in ReportMath.Buckets(period, groupBy))
        {
            var items = byBucket[bucket].ToList();
            var received = items.Sum(m => m.Received);
            var refunded = items.Sum(m => m.Refunded);
            var shown = bucket < period.From ? period.From : bucket;
            rows.Add(
            [
                shown,
                items.Where(m => m.Method == PaymentMethod.Cash).Sum(m => m.Received),
                items.Where(m => m.Method == PaymentMethod.Card).Sum(m => m.Received),
                items.Where(m => m.Method == PaymentMethod.Transfer).Sum(m => m.Received),
                received, refunded, received - refunded,
            ]);
            labels.Add(shown.ToString(groupBy == "month" ? "yyyy-MM" : "dd.MM", CultureInfo.InvariantCulture));
            nets.Add(received - refunded);
        }

        var totalReceived = current.Sum(m => m.Received);
        var totalRefunded = current.Sum(m => m.Refunded);
        var periods = Table(c, "periods",
            [("period", "date"), ("cash", "money"), ("card", "money"), ("transfer", "money"), ("received", "money"), ("refunds", "money"), ("net", "money")],
            rows,
            [
                null,
                current.Where(m => m.Method == PaymentMethod.Cash).Sum(m => m.Received),
                current.Where(m => m.Method == PaymentMethod.Card).Sum(m => m.Received),
                current.Where(m => m.Method == PaymentMethod.Transfer).Sum(m => m.Received),
                totalReceived, totalRefunded, totalReceived - totalRefunded,
            ]);
        var methods = Table(c, "methods", [("method", "text"), ("received", "money"), ("refunds", "money"), ("net", "money")],
            Enum.GetValues<PaymentMethod>().Select(method =>
            {
                var received = current.Where(m => m.Method == method).Sum(m => m.Received);
                var refunded = current.Where(m => m.Method == method).Sum(m => m.Refunded);
                return new object?[] { c.L($"method.{method}"), received, refunded, received - refunded };
            }).ToList(),
            [null, totalReceived, totalRefunded, totalReceived - totalRefunded]);

        var kpis = new[]
        {
            Kpi(c, "net", totalReceived - totalRefunded, "money", before.Sum(m => m.Received - m.Refunded)),
            Kpi(c, "received", totalReceived, "money", before.Sum(m => m.Received)),
            Kpi(c, "refunds", totalRefunded, "money", before.Sum(m => m.Refunded)),
            Kpi(c, "payments", current.Sum(m => m.Payments), "int", before.Sum(m => m.Payments)),
        };
        return Report(c, ReportCatalog.Receipts, period, null, kpis, new ReportChartDto(c.L("chart.receipts"), labels, nets), [periods, methods]);
    }

    // ---- Revenue by dentist and service ----

    private async Task<ReportDto> RevenueAsync(Context c, CancellationToken ct)
    {
        var period = Period(c);
        var previous = period.Previous();
        var start = previous.Window(c.Zone).Start;
        var split = period.Window(c.Zone).Start;
        var end = period.Window(c.Zone).End;

        var done = await db.TreatmentPlanItems.AsNoTracking()
            .Where(x => x.DoneById != null && x.DoneAt >= start && x.DoneAt < end)
            .GroupBy(x => new { x.DoneById, Current = x.DoneAt >= split })
            .Select(g => new { g.Key, Count = g.Count(), Value = g.Sum(x => x.Price) })
            .ToListAsync(ct);
        // Grouped by quantity and price so that line totals are rounded exactly as on the invoice.
        var lines = await (
            from line in db.InvoiceLines.AsNoTracking()
            join invoice in db.Invoices.AsNoTracking() on line.InvoiceId equals invoice.Id
            where invoice.Status == InvoiceStatus.Issued && invoice.IssuedAt >= start && invoice.IssuedAt < end
            group line by new { line.Description, line.Quantity, line.UnitPrice, Current = invoice.IssuedAt >= split } into g
            select new { g.Key, Count = g.Count() }).ToListAsync(ct);

        var users = await directory.ListAsync(tenant.RequireOrganization(), ct);
        var names = users.ToDictionary(u => u.Id, u => u.FullName);
        var dentists = done.Where(x => x.Key.Current)
            .Select(x => new { Name = names.GetValueOrDefault(x.Key.DoneById!.Value, "—"), x.Count, x.Value })
            .OrderByDescending(x => x.Value).ThenBy(x => x.Name, StringComparer.Ordinal).ToList();
        var services = lines.Where(x => x.Key.Current)
            .GroupBy(x => x.Key.Description)
            .Select(g => new
            {
                Name = g.Key,
                Quantity = g.Sum(x => x.Key.Quantity * x.Count),
                Amount = g.Sum(x => Money.Round(x.Key.Quantity * x.Key.UnitPrice) * x.Count),
            })
            .OrderByDescending(x => x.Amount).ThenBy(x => x.Name, StringComparer.Ordinal).ToList();

        var doneValue = dentists.Sum(x => x.Value);
        var billed = services.Sum(x => x.Amount);
        var dentistTable = Table(c, "dentists", [("dentist", "text"), ("doneItems", "int"), ("doneValue", "money")],
            dentists.Select(x => new object?[] { x.Name, x.Count, x.Value }).ToList(),
            [null, dentists.Sum(x => x.Count), doneValue]);
        var serviceTable = Table(c, "services", [("service", "text"), ("quantity", "decimal"), ("billed", "money")],
            services.Take(c.RowLimit).Select(x => new object?[] { x.Name, x.Quantity, x.Amount }).ToList(),
            [null, services.Sum(x => x.Quantity), billed], services.Count);

        var kpis = new[]
        {
            Kpi(c, "billed", billed, "money", lines.Where(x => !x.Key.Current).Sum(x => Money.Round(x.Key.Quantity * x.Key.UnitPrice) * x.Count)),
            Kpi(c, "doneValue", doneValue, "money", done.Where(x => !x.Key.Current).Sum(x => x.Value)),
            Kpi(c, "doneItems", dentists.Sum(x => x.Count), "int", done.Where(x => !x.Key.Current).Sum(x => x.Count)),
        };
        var chart = new ReportChartDto(c.L("chart.revenue"), dentists.Select(x => x.Name).ToList(), dentists.Select(x => x.Value).ToList());
        return Report(c, ReportCatalog.Revenue, period, null, kpis, chart, [dentistTable, serviceTable]);
    }

    // ---- Patients and recall ----

    private async Task<ReportDto> PatientsAsync(Context c, CancellationToken ct)
    {
        var period = Period(c);
        var previous = period.Previous();
        var months = c.Params.Months ?? DefaultRecallMonths;
        new Validator().Check(months is >= 1 and <= 60, nameof(c.Params.Months), "Use 1 to 60 months.").ThrowIfInvalid();
        var start = previous.Window(c.Zone).Start;
        var split = period.Window(c.Zone).Start;
        var end = period.Window(c.Zone).End;

        var created = (await db.Patients.AsNoTracking().Where(x => x.CreatedAt >= start && x.CreatedAt < end)
            .GroupBy(x => new { x.CreatedAt.Year, x.CreatedAt.Month, x.CreatedAt.Day, x.CreatedAt.Hour, Quarter = x.CreatedAt.Minute / 15 })
            .Select(g => new { g.Key, Count = g.Count() })
            .ToListAsync(ct))
            .Select(g => new { Date = ClinicTime.LocalDate(ReportMath.Instant(g.Key.Year, g.Key.Month, g.Key.Day, g.Key.Hour, g.Key.Quarter), c.Zone), g.Count })
            .ToList();
        var visits = (await db.Appointments.AsNoTracking()
            .Where(a => a.Status == AppointmentStatus.Completed && a.StartsAt >= start && a.StartsAt < end)
            .Select(a => new { a.PatientId, a.StartsAt })
            .ToListAsync(ct))
            .Select(a => new { a.PatientId, Date = ClinicTime.LocalDate(a.StartsAt, c.Zone) })
            .ToList();

        Task<int> ReturningAsync(DateTimeOffset from, DateTimeOffset to) => db.Appointments
            .Where(a => a.Status == AppointmentStatus.Completed && a.StartsAt >= from && a.StartsAt < to)
            .Select(a => a.PatientId).Distinct()
            .CountAsync(id => db.Appointments.Any(b => b.PatientId == id && b.Status == AppointmentStatus.Completed && b.StartsAt < from), ct);
        var returning = await ReturningAsync(split, end);
        var returningBefore = await ReturningAsync(start, split);

        var newCount = created.Where(x => period.Contains(x.Date)).Sum(x => x.Count);
        var active = visits.Where(x => period.Contains(x.Date)).Select(x => x.PatientId).Distinct().Count();

        var monthRows = new List<object?[]>();
        var labels = new List<string>();
        var values = new List<decimal>();
        foreach (var month in ReportMath.Buckets(period, "month"))
        {
            var fresh = created.Where(x => period.Contains(x.Date) && ReportMath.BucketStart(x.Date, "month") == month).Sum(x => x.Count);
            var seen = visits.Where(x => period.Contains(x.Date) && ReportMath.BucketStart(x.Date, "month") == month)
                .Select(x => x.PatientId).Distinct().Count();
            monthRows.Add([month < period.From ? period.From : month, fresh, seen]);
            labels.Add(month.ToString("yyyy-MM", CultureInfo.InvariantCulture));
            values.Add(fresh);
        }

        var now = clock.GetUtcNow();
        var cutoff = ClinicTime.CalendarDay(ReportMath.RecallCutoff(c.Today, months), c.Zone).Start;
        var due = db.Patients.AsNoTracking().Where(x => !x.IsArchived
            && db.Appointments.Any(a => a.PatientId == x.Id && a.Status == AppointmentStatus.Completed)
            && !db.Appointments.Any(a => a.PatientId == x.Id && a.Status == AppointmentStatus.Completed && a.StartsAt >= cutoff)
            && !db.Appointments.Any(a => a.PatientId == x.Id && a.StartsAt >= now
                && a.Status != AppointmentStatus.Cancelled && a.Status != AppointmentStatus.NoShow));
        var dueCount = await due.CountAsync(ct);
        var recall = await due
            .Select(x => new
            {
                x.Number, x.LastName, x.FirstName, x.MiddleName, x.Phone, x.Email,
                Last = db.Appointments.Where(a => a.PatientId == x.Id && a.Status == AppointmentStatus.Completed).Max(a => (DateTimeOffset?)a.StartsAt),
            })
            .OrderBy(x => x.Last).ThenBy(x => x.Number)
            .Take(c.RowLimit)
            .ToListAsync(ct);
        var recallRows = recall.Select(x =>
        {
            var last = ClinicTime.LocalDate(x.Last!.Value, c.Zone);
            return new object?[] { x.Number, Name(x.LastName, x.FirstName, x.MiddleName), x.Phone, x.Email, last, ReportMath.MonthsBetween(last, c.Today) };
        }).ToList();

        var kpis = new[]
        {
            Kpi(c, "newPatients", newCount, "int", created.Where(x => previous.Contains(x.Date)).Sum(x => x.Count)),
            Kpi(c, "activePatients", active, "int", visits.Where(x => previous.Contains(x.Date)).Select(x => x.PatientId).Distinct().Count()),
            Kpi(c, "returningPatients", returning, "int", returningBefore),
            Kpi(c, "recall", dueCount, "int"),
        };
        return Report(c, ReportCatalog.Patients, period, null, kpis, new ReportChartDto(c.L("chart.patients"), labels, values),
        [
            Table(c, "months", [("month", "date"), ("newPatients", "int"), ("activePatients", "int")], monthRows, null),
            Table(c, "recall",
                [("patientNumber", "int"), ("patient", "text"), ("phone", "text"), ("email", "text"), ("lastVisit", "date"), ("monthsSince", "int")],
                recallRows, null, dueCount),
        ]);
    }

    // ---- Schedule quality ----

    private sealed record Visit(Guid DentistId, Guid? ChairId, DateTimeOffset StartsAt, DateTimeOffset EndsAt,
        AppointmentStatus Status, DateTimeOffset? ArrivedAt, DateTimeOffset? StartedAt)
    {
        public bool Held => Status is not (AppointmentStatus.Cancelled or AppointmentStatus.NoShow);
        public Interval Time => new(StartsAt, EndsAt);
    }

    private async Task<List<Visit>> VisitsAsync(Interval window, CancellationToken ct)
    {
        var rows = await db.Appointments.AsNoTracking().Where(a => a.StartsAt >= window.Start && a.StartsAt < window.End)
            .Select(a => new { a.DentistId, a.ChairId, a.StartsAt, a.EndsAt, a.Status, a.ArrivedAt, a.StartedAt })
            .Take(MaxVisits + 1)
            .ToListAsync(ct);
        new Validator().Check(rows.Count <= MaxVisits, "from", "Too many appointments; choose a shorter period.").ThrowIfInvalid();
        return rows.Select(a => new Visit(a.DentistId, a.ChairId, a.StartsAt, a.EndsAt, a.Status, a.ArrivedAt, a.StartedAt)).ToList();
    }

    /// <summary>Working hours of every day on which the clinic had at least one visit; there is no holiday calendar.</summary>
    private static List<Interval> WorkingDays(IEnumerable<Visit> visits, TimeOnly from, TimeOnly to, TimeZoneInfo zone) =>
        visits.Where(v => v.Held).Select(v => ClinicTime.LocalDate(v.StartsAt, zone)).Distinct()
            .Select(d => ClinicTime.WorkingHours(d, from, to, zone)).ToList();

    private static decimal? AverageWait(IEnumerable<Visit> visits)
    {
        var waits = visits.Where(v => v.ArrivedAt is not null && v.StartedAt is not null)
            .Select(v => Math.Max(0, (v.StartedAt!.Value - v.ArrivedAt!.Value).TotalMinutes)).ToList();
        return waits.Count == 0 ? null : decimal.Round((decimal)waits.Average(), 0, MidpointRounding.AwayFromZero);
    }

    private sealed record ScheduleStats(int Visits, int Utilisation, int CancelRate, int NoShowRate, decimal AverageWait,
        int ArrivedOnTime, int StartedOnTime);

    private static ScheduleStats Stats(List<Visit> visits, List<Interval> days, IReadOnlyCollection<Guid> dentists)
    {
        var byDentist = visits.Where(v => v.Held).ToLookup(v => v.DentistId, v => v.Time);
        var load = dentists.Select(id => ReportMath.Utilisation(byDentist[id], days)).ToList();
        var arrived = visits.Where(v => v.ArrivedAt is not null).ToList();
        var started = visits.Where(v => v.StartedAt is not null).ToList();
        return new ScheduleStats(
            visits.Count,
            Intervals.Percent(load.Sum(x => x.Booked), load.Sum(x => x.Capacity)),
            ReportMath.Share(visits.Count(v => v.Status == AppointmentStatus.Cancelled), visits.Count),
            ReportMath.Share(visits.Count(v => v.Status == AppointmentStatus.NoShow), visits.Count),
            AverageWait(visits) ?? 0,
            ReportMath.Share(arrived.Count(v => v.ArrivedAt <= v.StartsAt + ArrivalGrace), arrived.Count),
            ReportMath.Share(started.Count(v => v.StartedAt <= v.StartsAt + StartGrace), started.Count));
    }

    private static decimal Hours(int minutes) => decimal.Round(minutes / 60m, 1, MidpointRounding.AwayFromZero);

    private async Task<ReportDto> ScheduleAsync(Context c, CancellationToken ct)
    {
        var period = Period(c);
        var visits = await VisitsAsync(period.Window(c.Zone), ct);
        var before = await VisitsAsync(period.Previous().Window(c.Zone), ct);
        var clinic = await db.Clinics.AsNoTracking().OrderByDescending(x => x.IsPrimary)
            .Select(x => new { x.WorkdayStart, x.WorkdayEnd }).FirstOrDefaultAsync(ct) ?? throw new NotFoundException();
        var days = WorkingDays(visits, clinic.WorkdayStart, clinic.WorkdayEnd, c.Zone);
        var daysBefore = WorkingDays(before, clinic.WorkdayStart, clinic.WorkdayEnd, c.Zone);

        var users = await directory.ListAsync(tenant.RequireOrganization(), ct);
        var names = users.ToDictionary(u => u.Id, u => u.FullName);
        var working = users.Where(u => u.IsActive && u.Roles.Contains(RoleNames.Dentist)).Select(u => u.Id).ToList();
        var dentistIds = working.Union(visits.Select(v => v.DentistId)).ToList();
        var stats = Stats(visits, days, dentistIds);
        var past = Stats(before, daysBefore, working.Union(before.Select(v => v.DentistId)).ToList());

        var byDentist = visits.ToLookup(v => v.DentistId);
        var dentistLoad = dentistIds.Select(id =>
        {
            var own = byDentist[id].ToList();
            var (booked, capacity) = ReportMath.Utilisation(own.Where(v => v.Held).Select(v => v.Time), days);
            return new { Name = names.GetValueOrDefault(id, "—"), Own = own, Booked = booked, Capacity = capacity, Percent = Intervals.Percent(booked, capacity) };
        }).OrderByDescending(x => x.Percent).ThenBy(x => x.Name, StringComparer.Ordinal).ToList();
        var dentistTable = Table(c, "dentists",
            [("dentist", "text"), ("visits", "int"), ("completed", "int"), ("cancelled", "int"), ("noShow", "int"),
             ("bookedHours", "decimal"), ("capacityHours", "decimal"), ("utilisation", "percent"), ("avgWait", "decimal")],
            dentistLoad.Select(x => new object?[]
            {
                x.Name, x.Own.Count,
                x.Own.Count(v => v.Status == AppointmentStatus.Completed),
                x.Own.Count(v => v.Status == AppointmentStatus.Cancelled),
                x.Own.Count(v => v.Status == AppointmentStatus.NoShow),
                Hours(x.Booked), Hours(x.Capacity), x.Percent, AverageWait(x.Own),
            }).ToList(), null);

        var rooms = await db.Rooms.AsNoTracking().Select(x => new { x.Id, x.Name }).ToDictionaryAsync(x => x.Id, x => x.Name, ct);
        var chairs = await db.Chairs.AsNoTracking().Select(x => new { x.Id, x.RoomId, x.Name, x.IsActive }).ToListAsync(ct);
        var byChair = visits.Where(v => v.ChairId is not null).ToLookup(v => v.ChairId!.Value);
        var chairRows = chairs.Where(x => x.IsActive || byChair.Contains(x.Id))
            .Select(x => new { Name = $"{rooms.GetValueOrDefault(x.RoomId, "—")} · {x.Name}", Own = byChair[x.Id].ToList() })
            .OrderBy(x => x.Name, StringComparer.Ordinal)
            .Select(x =>
            {
                var (booked, capacity) = ReportMath.Utilisation(x.Own.Where(v => v.Held).Select(v => v.Time), days);
                return new object?[] { x.Name, x.Own.Count, Hours(booked), Hours(capacity), Intervals.Percent(booked, capacity) };
            }).ToList();
        var chairTable = Table(c, "chairs",
            [("chair", "text"), ("visits", "int"), ("bookedHours", "decimal"), ("capacityHours", "decimal"), ("utilisation", "percent")],
            chairRows, null);

        var cells = visits.Where(v => v.Held)
            .Select(v => TimeZoneInfo.ConvertTime(v.StartsAt, c.Zone))
            .GroupBy(t => (Day: ((int)t.DayOfWeek + 6) % 7, t.Hour))
            .ToDictionary(g => g.Key, g => g.Count());
        var first = Math.Min(clinic.WorkdayStart.Hour, cells.Count == 0 ? 23 : cells.Keys.Min(k => k.Hour));
        var last = Math.Max(clinic.WorkdayEnd.AddMinutes(-1).Hour, cells.Count == 0 ? 0 : cells.Keys.Max(k => k.Hour));
        var hours = Enumerable.Range(first, Math.Max(0, last - first + 1)).ToList();
        var heatColumns = new List<ReportColumnDto> { new("weekday", c.L("col.weekday"), "text") };
        heatColumns.AddRange(hours.Select(h => new ReportColumnDto($"h{h}", $"{h:00}:00", "heat")));
        var heatRows = Enumerable.Range(0, 7)
            .Select(d => new object?[] { c.L($"weekday.{d + 1}") }.Concat(hours.Select(h => (object?)cells.GetValueOrDefault((d, h)))).ToArray())
            .ToList();
        var heat = new ReportTableDto("heatmap", c.L("table.heatmap"), heatColumns, heatRows, null, false, heatRows.Count);

        var kpis = new[]
        {
            Kpi(c, "visits", stats.Visits, "int", past.Visits),
            Kpi(c, "utilisation", stats.Utilisation, "percent", past.Utilisation),
            Kpi(c, "cancelRate", stats.CancelRate, "percent", past.CancelRate),
            Kpi(c, "noShowRate", stats.NoShowRate, "percent", past.NoShowRate),
            Kpi(c, "avgWait", stats.AverageWait, "int", past.AverageWait),
            Kpi(c, "arrivedOnTime", stats.ArrivedOnTime, "percent", past.ArrivedOnTime),
            Kpi(c, "startedOnTime", stats.StartedOnTime, "percent", past.StartedOnTime),
        };
        var chart = new ReportChartDto(c.L("chart.schedule"), dentistLoad.Select(x => x.Name).ToList(), dentistLoad.Select(x => (decimal)x.Percent).ToList());
        return Report(c, ReportCatalog.Schedule, period, null, kpis, chart, [dentistTable, chairTable, heat]);
    }

    // ---- Treatment plan funnel ----

    private async Task<ReportDto> FunnelAsync(Context c, CancellationToken ct)
    {
        var period = Period(c);
        var start = period.Previous().Window(c.Zone).Start;
        var split = period.Window(c.Zone).Start;
        var end = period.Window(c.Zone).End;

        // A plan that left the draft state counts as presented; plans are grouped by the date they were created.
        var plans = db.TreatmentPlans.AsNoTracking()
            .Where(x => x.Status != PlanStatus.Draft && x.CreatedAt >= start && x.CreatedAt < end);
        var counts = await plans.GroupBy(x => new { x.Status, Current = x.CreatedAt >= split })
            .Select(g => new { g.Key, Count = g.Count() }).ToListAsync(ct);
        var sums = await (
            from item in db.TreatmentPlanItems.AsNoTracking()
            join plan in plans on item.PlanId equals plan.Id
            group item by new { plan.Status, Current = plan.CreatedAt >= split, Done = item.DoneAt != null } into g
            select new { g.Key, Amount = g.Sum(x => x.Price) }).ToListAsync(ct);

        static bool Accepted(PlanStatus s) => s is PlanStatus.Accepted or PlanStatus.Completed;
        (int Presented, int Accepted, int Done, decimal PresentedAmount, decimal AcceptedAmount, decimal DoneAmount) Stage(bool current)
        {
            var n = counts.Where(x => x.Key.Current == current).ToList();
            var s = sums.Where(x => x.Key.Current == current).ToList();
            return (n.Sum(x => x.Count),
                n.Where(x => Accepted(x.Key.Status)).Sum(x => x.Count),
                n.Where(x => x.Key.Status == PlanStatus.Completed).Sum(x => x.Count),
                s.Sum(x => x.Amount),
                s.Where(x => Accepted(x.Key.Status)).Sum(x => x.Amount),
                s.Where(x => Accepted(x.Key.Status) && x.Key.Done).Sum(x => x.Amount));
        }
        var now = Stage(true);
        var past = Stage(false);

        var rows = new List<object?[]>
        {
            new object?[] { c.L("stage.presented"), now.Presented, now.PresentedAmount, ReportMath.Share(now.Presented, now.Presented), ReportMath.Share(now.PresentedAmount, now.PresentedAmount) },
            new object?[] { c.L("stage.accepted"), now.Accepted, now.AcceptedAmount, ReportMath.Share(now.Accepted, now.Presented), ReportMath.Share(now.AcceptedAmount, now.PresentedAmount) },
            new object?[] { c.L("stage.done"), now.Done, now.DoneAmount, ReportMath.Share(now.Done, now.Presented), ReportMath.Share(now.DoneAmount, now.PresentedAmount) },
        };
        var kpis = new[]
        {
            Kpi(c, "presented", now.Presented, "int", past.Presented),
            Kpi(c, "accepted", now.Accepted, "int", past.Accepted),
            Kpi(c, "completedPlans", now.Done, "int", past.Done),
            Kpi(c, "acceptance", ReportMath.Share(now.Accepted, now.Presented), "percent", ReportMath.Share(past.Accepted, past.Presented)),
        };
        var chart = new ReportChartDto(c.L("chart.funnel"),
            [c.L("stage.presented"), c.L("stage.accepted"), c.L("stage.done")], [now.Presented, now.Accepted, now.Done]);
        return Report(c, ReportCatalog.Funnel, period, null, kpis, chart,
        [
            Table(c, "stages", [("stage", "text"), ("plans", "int"), ("amount", "money"), ("conversionCount", "percent"), ("conversionAmount", "percent")], rows, null),
        ]);
    }

    // ---- Stock value and expiry ----

    private async Task<ReportDto> StockAsync(Context c, CancellationToken ct)
    {
        var batches = await (
            from batch in db.StockBatches.AsNoTracking()
            join item in db.StockItems.AsNoTracking() on batch.ItemId equals item.Id
            where batch.Remaining > 0
            select new { item.Name, item.Unit, batch.BatchNumber, batch.ExpiresOn, batch.Remaining, batch.UnitCost }).ToListAsync(ct);

        var priced = batches.Select(x =>
        {
            int? left = x.ExpiresOn is { } on ? on.DayNumber - c.Today.DayNumber : null;
            var state = left < 0 ? "expired" : left <= StockForecast.ExpiryWarningDays ? "expiring" : "ok";
            return new { Batch = x, Left = left, State = state, Value = Money.Round(x.Remaining * x.UnitCost) };
        })
            .OrderBy(x => x.Batch.ExpiresOn ?? DateOnly.MaxValue).ThenBy(x => x.Batch.Name, StringComparer.Ordinal)
            .ThenBy(x => x.Batch.BatchNumber, StringComparer.Ordinal).ToList();

        decimal ValueOf(string state) => priced.Where(x => x.State == state).Sum(x => x.Value);
        var total = priced.Sum(x => x.Value);
        var rows = priced.Take(c.RowLimit).Select(x => new object?[]
        {
            x.Batch.Name, x.Batch.BatchNumber, x.Batch.ExpiresOn, x.Left, x.Batch.Remaining, x.Batch.Unit, x.Batch.UnitCost, x.Value, c.L($"state.{x.State}"),
        }).ToList();
        var table = Table(c, "batches",
            [("item", "text"), ("batch", "text"), ("expires", "date"), ("daysLeft", "int"), ("remaining", "decimal"), ("unit", "text"),
             ("unitCost", "money"), ("value", "money"), ("state", "text")],
            rows, [null, null, null, null, null, null, null, total, null], priced.Count);

        var kpis = new[]
        {
            Kpi(c, "stockValue", total, "money"),
            Kpi(c, "expiredValue", ValueOf("expired"), "money"),
            Kpi(c, "expiringValue", ValueOf("expiring"), "money"),
            Kpi(c, "batches", priced.Count, "int"),
        };
        var chart = new ReportChartDto(c.L("chart.stock"),
            [c.L("state.ok"), c.L("state.expiring"), c.L("state.expired")], [ValueOf("ok"), ValueOf("expiring"), ValueOf("expired")]);
        return Report(c, ReportCatalog.Stock, null, c.Today, kpis, chart, [table]);
    }

    // ---- Shared ----

    private static ReportPeriod Period(Context c)
    {
        var to = c.Params.To ?? c.Today;
        var from = c.Params.From ?? to.AddDays(-29);
        new Validator()
            .Check(from.Year >= 2000 && to.Year <= 2100, nameof(c.Params.From), "Out of allowed range.")
            .Check(from <= to, nameof(c.Params.To), "The end must not be before the start.")
            .Check(to.DayNumber - from.DayNumber < MaxPeriodDays, nameof(c.Params.To), $"The period is limited to {MaxPeriodDays} days.")
            .ThrowIfInvalid();
        return new ReportPeriod(from, to);
    }

    private static ReportKpiDto Kpi(Context c, string key, decimal value, string type, decimal? previous = null) =>
        new(key, c.L($"kpi.{key}"), value, type, previous, previous is { } p ? ReportMath.ChangePercent(value, p) : null);

    /// <param name="totalRows">Number of rows before the limit, when the caller has already applied it.</param>
    private static ReportTableDto Table(Context c, string key, IReadOnlyList<(string Key, string Type)> columns,
        List<object?[]> rows, object?[]? totals, int? totalRows = null)
    {
        var all = totalRows ?? rows.Count;
        var shown = rows.Count > c.RowLimit ? rows.GetRange(0, c.RowLimit) : rows;
        return new ReportTableDto(key, c.L($"table.{key}"),
            columns.Select(x => new ReportColumnDto(x.Key, c.L($"col.{x.Key}"), x.Type)).ToList(),
            shown, totals, all > shown.Count, all);
    }

    private ReportDto Report(Context c, string key, ReportPeriod? period, DateOnly? asOf, IReadOnlyList<ReportKpiDto> kpis,
        ReportChartDto? chart, IReadOnlyList<ReportTableDto> tables)
    {
        var previous = period?.Previous();
        return new ReportDto(key, c.L($"report.{key}"), c.Currency, period?.From, period?.To, asOf, previous?.From, previous?.To,
            clock.GetUtcNow(), kpis, chart, tables);
    }

    private static string Name(string? last, string? first, string? middle) =>
        string.Join(' ', new[] { last, first, middle }.Where(x => !string.IsNullOrWhiteSpace(x)));
}
