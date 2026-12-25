using Tabassum.Application.Abstractions;
using Tabassum.Application.Scheduling;
using Tabassum.Contracts;
using Tabassum.Domain.Clinical;
using Tabassum.Domain.Organizations;
using Tabassum.Domain.Scheduling;
using Tabassum.Domain.Security;
using Microsoft.EntityFrameworkCore;

namespace Tabassum.Application.Scheduling;

/// <summary>Read side of the smart schedule: the working day, free slots and who could take them.</summary>
public sealed class ScheduleService(IAppDbContext db, IUserDirectory users, ITenantContext tenant, IAuditWriter audit, TimeProvider clock)
{
    public const int MaxSearchDays = 31;
    public const int MaxSlots = 50;
    public const int MaxCandidates = 20;

    private sealed record Hours(TimeZoneInfo Zone, TimeOnly Start, TimeOnly End, int SlotMinutes)
    {
        public Interval On(DateOnly date) => ClinicTime.WorkingHours(date, Start, End, Zone);
    }

    public async Task<ScheduleDayDto> DayAsync(DateOnly? date, CancellationToken ct)
    {
        var hours = await HoursAsync(ct);
        var now = clock.GetUtcNow();
        var day = date ?? ClinicTime.LocalDate(now, hours.Zone);
        ValidateDate(day, "date");
        var calendar = ClinicTime.CalendarDay(day, hours.Zone);
        var work = hours.On(day);
        var (from, to) = (calendar.Start, calendar.End);

        var rows = await (from a in db.Appointments.AsNoTracking()
                          join p in db.Patients.AsNoTracking() on a.PatientId equals p.Id
                          where a.StartsAt < to && a.EndsAt > @from
                          orderby a.StartsAt, a.Id
                          select new { a, p.LastName, p.FirstName, p.Phone }).ToListAsync(ct);

        var patientIds = rows.Select(r => r.a.PatientId).Distinct().ToList();
        var noShows = (await db.Appointments.AsNoTracking()
                .Where(a => patientIds.Contains(a.PatientId) && a.Status == AppointmentStatus.NoShow && a.StartsAt < to)
                .Select(a => new { a.PatientId, a.StartsAt }).ToListAsync(ct))
            .ToLookup(a => a.PatientId, a => a.StartsAt);

        var allUsers = await users.ListAsync(tenant.RequireOrganization(), ct);
        var names = allUsers.ToDictionary(u => u.Id, u => u.FullName);
        var chairs = await db.Chairs.AsNoTracking().OrderBy(c => c.Name).ThenBy(c => c.Id).ToListAsync(ct);
        var chairNames = chairs.ToDictionary(c => c.Id, c => c.Name);

        var visits = rows.Select(r => new ScheduleVisitDto(r.a.Id, r.a.PatientId, $"{r.LastName} {r.FirstName}", r.Phone,
            r.a.DentistId, names.GetValueOrDefault(r.a.DentistId, "—"),
            r.a.ChairId, r.a.ChairId is { } c ? chairNames.GetValueOrDefault(c) : null,
            r.a.StartsAt, r.a.EndsAt, r.a.Status.ToString(), r.a.Reason, r.a.ArrivedAt, r.a.StartedAt, r.a.CompletedAt,
            WaitTime.Minutes(r.a.Status, r.a.ArrivedAt, r.a.StartedAt, now, hours.Zone),
            noShows[r.a.PatientId].Count(s => s < r.a.StartsAt))).ToList();

        var active = rows.Select(r => r.a).Where(a => a.IsActive).ToList();
        var byDentist = active.ToLookup(a => a.DentistId, a => new Interval(a.StartsAt, a.EndsAt));
        var dentists = ActiveDentists(allUsers).Select(u =>
        {
            var booked = Intervals.BookedMinutes(byDentist[u.Id], work);
            return new DentistUtilizationDto(u.Id, u.FullName, booked, work.Minutes, Intervals.Percent(booked, work.Minutes));
        }).ToList();
        var byChair = active.Where(a => a.ChairId is not null).ToLookup(a => a.ChairId!.Value, a => new Interval(a.StartsAt, a.EndsAt));
        var chairLoad = chairs.Where(c => c.IsActive).Select(c =>
        {
            var booked = Intervals.BookedMinutes(byChair[c.Id], work);
            return new ChairUtilizationDto(c.Id, c.Name, booked, work.Minutes, Intervals.Percent(booked, work.Minutes));
        }).ToList();

        var capacity = dentists.Sum(d => d.CapacityMinutes);
        var bookedTotal = dentists.Sum(d => d.BookedMinutes);
        var waits = visits.Where(v => v.WaitMinutes is not null).Select(v => v.WaitMinutes!.Value).ToList();
        int Count(AppointmentStatus s) => rows.Count(r => r.a.Status == s);
        var summary = new ScheduleSummaryDto(capacity, bookedTotal, Intervals.Percent(bookedTotal, capacity), rows.Count,
            Count(AppointmentStatus.Completed), Count(AppointmentStatus.Arrived), Count(AppointmentStatus.InProgress),
            Count(AppointmentStatus.NoShow), Count(AppointmentStatus.Cancelled),
            waits.Count == 0 ? null : (int)Math.Round(waits.Average(), MidpointRounding.AwayFromZero),
            waits.Count == 0 ? null : waits.Max(), waits.Count);

        return new ScheduleDayDto(day, work.Start, work.End, hours.SlotMinutes, summary, dentists, chairLoad, visits);
    }

    public async Task<IReadOnlyList<FreeSlotDto>> SlotsAsync(int? durationMinutes, DateOnly? from, int? days, Guid? dentistId, Guid? chairId, int? limit, CancellationToken ct)
    {
        var duration = durationMinutes ?? 30;
        var span = days ?? 7;
        var take = limit ?? 12;
        new Validator()
            .Check(duration is >= 5 and <= 480, nameof(durationMinutes), "Between 5 and 480.")
            .Check(span is >= 1 and <= MaxSearchDays, nameof(days), $"Between 1 and {MaxSearchDays}.")
            .Check(take is >= 1 and <= MaxSlots, nameof(limit), $"Between 1 and {MaxSlots}.")
            .ThrowIfInvalid();
        var hours = await HoursAsync(ct);
        var now = clock.GetUtcNow();
        var first = from ?? ClinicTime.LocalDate(now, hours.Zone);
        ValidateDate(first, nameof(from));

        var dentists = ActiveDentists(await users.ListAsync(tenant.RequireOrganization(), ct)).ToList();
        if (dentistId is { } wanted)
        {
            dentists = dentists.Where(d => d.Id == wanted).ToList();
            new Validator().Check(dentists.Count == 1, nameof(dentistId), "Dentist not found.").ThrowIfInvalid();
        }
        if (chairId is { } chair && !await db.Chairs.AnyAsync(c => c.Id == chair && c.IsActive, ct))
            throw new ValidationFailedException(new Dictionary<string, string[]> { [nameof(chairId)] = ["Chair not found."] });

        var windows = Enumerable.Range(0, span).Select(i => hours.On(first.AddDays(i))).ToList();
        var rangeStart = ClinicTime.CalendarDay(first, hours.Zone).Start;
        var rangeEnd = ClinicTime.CalendarDay(first.AddDays(span - 1), hours.Zone).End;
        var busy = await db.Appointments.AsNoTracking()
            .Where(a => a.StartsAt < rangeEnd && a.EndsAt > rangeStart
                        && a.Status != AppointmentStatus.Cancelled && a.Status != AppointmentStatus.NoShow)
            .Select(a => new { a.DentistId, a.ChairId, a.StartsAt, a.EndsAt }).ToListAsync(ct);
        var byDentist = busy.ToLookup(a => a.DentistId, a => new Interval(a.StartsAt, a.EndsAt));
        var chairBusy = chairId is null ? [] : busy.Where(a => a.ChairId == chairId).Select(a => new Interval(a.StartsAt, a.EndsAt)).ToList();

        var search = new SlotSearch(duration, hours.SlotMinutes, now, take, windows,
            dentists.Select(d => new SlotDentist(d.Id, d.FullName, byDentist[d.Id].ToList())).ToList(), chairBusy);
        return SlotFinder.Find(search)
            .Select(s => new FreeSlotDto(s.DentistId, s.DentistName, s.StartsAt, s.EndsAt, s.Score, s.Reasons)).ToList();
    }

    /// <param name="includeClinical">Whether the caller holds clinical.read; without it no treatment-plan data is even queried.</param>
    public async Task<IReadOnlyList<SlotCandidateDto>> CandidatesAsync(Guid dentistId, DateTimeOffset startsAt, int durationMinutes, bool includeClinical, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        new Validator()
            .Check(durationMinutes is >= 5 and <= 480, nameof(durationMinutes), "Between 5 and 480.")
            .Check(startsAt < now.AddYears(3), nameof(startsAt), "Out of allowed range.")
            .ThrowIfInvalid();
        var start = startsAt.ToUniversalTime();
        if (start < now) return [];
        var end = start.AddMinutes(durationMinutes);
        var dentist = await users.FindAsync(tenant.RequireOrganization(), dentistId, ct);
        new Validator().Check(dentist is not null && ActiveDentists([dentist]).Any(), nameof(dentistId), "Dentist not found.").ThrowIfInvalid();
        var hours = await HoursAsync(ct);

        // Patients who already have a visit at that time cannot take the slot.
        var occupied = db.Appointments.Where(a => a.StartsAt < end && a.EndsAt > start
            && a.Status != AppointmentStatus.Cancelled && a.Status != AppointmentStatus.NoShow);

        var waitlist = await (from w in db.Waitlist.AsNoTracking()
                              join p in db.Patients.AsNoTracking() on w.PatientId equals p.Id
                              where w.Status == WaitlistStatus.Waiting && !p.IsArchived
                                  && (w.DentistId == null || w.DentistId == dentistId)
                                  && !occupied.Any(a => a.PatientId == w.PatientId)
                              orderby w.CreatedAt
                              select new { w, p.LastName, p.FirstName, p.Phone }).Take(500).ToListAsync(ct);

        var plans = new List<PlanCandidate>();
        if (includeClinical)
        {
            var rows = await (from t in db.TreatmentPlans.AsNoTracking()
                              join p in db.Patients.AsNoTracking() on t.PatientId equals p.Id
                              where t.Status == PlanStatus.Accepted && !p.IsArchived
                                  && db.TreatmentPlanItems.Any(i => i.PlanId == t.Id && i.DoneAt == null)
                                  && !db.Appointments.Any(a => a.PatientId == t.PatientId && a.EndsAt > now
                                      && a.Status != AppointmentStatus.Cancelled && a.Status != AppointmentStatus.NoShow)
                              orderby t.ConsentAt
                              select new { t.Id, t.PatientId, t.Title, t.ConsentAt, t.CreatedAt, p.LastName, p.FirstName, p.Phone })
                .Take(200).ToListAsync(ct);
            plans = rows.Select(r => new PlanCandidate(r.Id, r.PatientId, $"{r.LastName} {r.FirstName}", r.Phone, r.ConsentAt ?? r.CreatedAt, r.Title)).ToList();
        }

        var ranked = CandidateRanker.Rank(dentistId, ClinicTime.LocalDate(start, hours.Zone), now,
            waitlist.Select(r => new WaitlistCandidate(r.w.Id, r.w.PatientId, $"{r.LastName} {r.FirstName}", r.Phone,
                r.w.DentistId, r.w.PreferredFrom, r.w.PreferredTo, r.w.CreatedAt, r.w.Note)),
            plans, MaxCandidates);

        if (ranked.Any(r => r.Source == CandidateRanker.PlanSource))
        {
            audit.Record("clinical.plans.candidates_listed", nameof(TreatmentPlan));
            await db.SaveChangesAsync(ct);
        }
        return ranked.Select(r => new SlotCandidateDto(r.Source, r.Id, r.PatientId, r.PatientName, r.Phone, r.Score, r.Reasons, r.Note)).ToList();
    }

    private static IEnumerable<UserRecord> ActiveDentists(IEnumerable<UserRecord> all) =>
        all.Where(DentistRule.IsBookable)
            .OrderBy(u => u.FullName, StringComparer.Ordinal).ThenBy(u => u.Id);

    private static void ValidateDate(DateOnly date, string field) =>
        new Validator().Check(date.Year is >= 2000 and <= 2100, field, "Out of allowed range.").ThrowIfInvalid();

    /// <summary>Working hours of the primary branch in the organization's time zone.</summary>
    private async Task<Hours> HoursAsync(CancellationToken ct)
    {
        var zoneId = await db.Organizations.AsNoTracking().Select(o => o.TimeZoneId).SingleOrDefaultAsync(ct) ?? throw new NotFoundException();
        var clinic = await db.Clinics.AsNoTracking().SingleOrDefaultAsync(c => c.IsPrimary, ct) ?? throw new NotFoundException();
        return new Hours(TimeZoneInfo.FindSystemTimeZoneById(zoneId), clinic.WorkdayStart, clinic.WorkdayEnd, clinic.SlotMinutes);
    }
}
