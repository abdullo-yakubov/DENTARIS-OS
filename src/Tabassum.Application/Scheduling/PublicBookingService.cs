using System.Security.Cryptography;
using Tabassum.Application.Abstractions;
using Tabassum.Application.Scheduling;
using Tabassum.Contracts;
using Tabassum.Domain.Organizations;
using Tabassum.Domain.Patients;
using Tabassum.Domain.Scheduling;
using Microsoft.EntityFrameworkCore;

namespace Tabassum.Application.Scheduling;

/// <summary>
/// Anonymous side of online booking. Every call first resolves an enabled slug to its organization and only then
/// enters the public tenant scope. No personal data is returned or logged, and nothing is sent to anyone.
/// </summary>
public sealed class PublicBookingService(IAppDbContext db, IPublicTenantScope scope, IUserDirectory users, IAuditWriter audit, TimeProvider clock)
{
    public const int MaxNewPerPhone = 3;
    public const int MaxNewPerDay = 100;
    public const int ReferenceLength = 8;
    /// <summary>No 0/O, 1/I: the code is read out over the phone.</summary>
    public const string ReferenceAlphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

    private const string SlotGone = "This time is no longer available. Please choose another one.";
    private const string TooMany = "Too many pending requests. Please wait for the clinic to call you.";
    private const string SlotGoneCode = "booking.slot_gone";

    private sealed record Context(Guid OrganizationId, OnlineBookingSettings Settings, TimeZoneInfo Zone, Clinic Clinic)
    {
        public DateOnly LastDate(DateTimeOffset now) => ClinicTime.LocalDate(now, Zone).AddDays(Settings.HorizonDays);

        public DateOnly FirstDate(DateTimeOffset now)
        {
            var first = ClinicTime.LocalDate(now.AddHours(Settings.LeadHours), Zone);
            var last = LastDate(now);
            return first > last ? last : first;
        }
    }

    public async Task<PublicBookingInfoDto> InfoAsync(string slug, CancellationToken ct)
    {
        var c = await EnterAsync(slug, ct);
        var now = clock.GetUtcNow();
        var dentists = new List<PublicDentistDto>();
        foreach (var d in await DentistsAsync(c.OrganizationId, ct))
        {
            var profile = await users.FindProfileAsync(c.OrganizationId, d.Id, ct);
            dentists.Add(new PublicDentistDto(d.Id, d.FullName, profile?.Fields.Specialization));
        }
        return new PublicBookingInfoDto(c.Clinic.Name, c.Settings.Message, c.Settings.DurationMinutes, c.Zone.Id,
            c.FirstDate(now), c.LastDate(now), dentists);
    }

    public async Task<IReadOnlyList<PublicSlotDto>> SlotsAsync(string slug, DateOnly? date, Guid? dentistId, CancellationToken ct)
    {
        var c = await EnterAsync(slug, ct);
        if (date is not { } day) throw Invalid(nameof(date), "Required.");
        var dentists = await DentistsAsync(c.OrganizationId, ct);
        if (dentistId is { } wanted)
        {
            dentists = dentists.Where(d => d.Id == wanted).ToList();
            if (dentists.Count == 0) throw Invalid(nameof(dentistId), "Dentist not found.");
        }
        return await FreeAsync(c, day, dentists, ct);
    }

    public async Task<PublicBookingReceiptDto> SubmitAsync(string slug, PublicBookingInput r, CancellationToken ct)
    {
        var c = await EnterAsync(slug, ct);
        var startsAt = r.StartsAt.ToUniversalTime();
        // A filled honeypot gets the usual answer and leaves no trace.
        if (!string.IsNullOrEmpty(r.Website)) return new PublicBookingReceiptDto(NewReference(), startsAt);

        var phone = r.Phone?.Trim() ?? "";
        var digits = PatientSearch.NormalizePhone(phone);
        new Validator()
            .Required(r.LastName, nameof(r.LastName), 100).Required(r.FirstName, nameof(r.FirstName), 100)
            .Required(phone, nameof(r.Phone), 40)
            .Check(digits.Length is >= 7 and <= 15 && phone.All(ch => char.IsAsciiDigit(ch) || " +-()".Contains(ch)), nameof(r.Phone), "Invalid phone.")
            .Optional(r.Comment, nameof(r.Comment), 300)
            .Check(r.Consent, nameof(r.Consent), "Consent is required.")
            .Check(r.DentistId != Guid.Empty, nameof(r.DentistId), "Required.")
            .ThrowIfInvalid();

        var dentists = (await DentistsAsync(c.OrganizationId, ct)).Where(d => d.Id == r.DentistId).ToList();
        // The range check comes first so that a far-off date never reaches date arithmetic.
        var now = clock.GetUtcNow();
        if (dentists.Count == 0 || startsAt <= now || startsAt > now.AddDays(c.Settings.HorizonDays + 2)) throw new ConflictException(SlotGone, SlotGoneCode);
        // Check and insert are serialized per organization: two concurrent requests can neither take one time
        // nor slip past the limits. The lock is released with the transaction.
        await using var tx = await db.BeginTransactionAsync(ct);
        await db.LockAsync($"booking:{c.OrganizationId}", ct);
        now = clock.GetUtcNow();
        var free = await FreeAsync(c, ClinicTime.LocalDate(startsAt, c.Zone), dentists, ct);
        if (!free.Any(s => s.StartsAt == startsAt)) throw new ConflictException(SlotGone, SlotGoneCode);

        var since = now.AddDays(-1);
        var tail = BookingService.PhoneTail(digits);
        if (await db.BookingRequests.CountAsync(x => x.Status == BookingRequestStatus.New && x.PhoneDigits.EndsWith(tail), ct) >= MaxNewPerPhone
            || await db.BookingRequests.CountAsync(x => x.Status == BookingRequestStatus.New && x.CreatedAt >= since, ct) >= MaxNewPerDay)
            throw new ConflictException(TooMany, "booking.too_many");

        BookingRequest request;
        try
        {
            request = BookingRequest.Create(r.DentistId, startsAt, c.Settings.DurationMinutes, r.LastName!.Trim(), r.FirstName!.Trim(),
                phone, digits, string.IsNullOrWhiteSpace(r.Comment) ? null : r.Comment.Trim(), NewReference(), now);
        }
        catch (ArgumentException e)
        {
            throw Invalid(e.ParamName ?? "request", "Invalid value.");
        }
        db.BookingRequests.Add(request);
        audit.Record("booking.requested", nameof(BookingRequest), request.Id.ToString());
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return new PublicBookingReceiptDto(request.Reference, request.StartsAt);
    }

    public static string NewReference() => RandomNumberGenerator.GetString(ReferenceAlphabet, ReferenceLength);

    /// <summary>Unknown and disabled addresses are indistinguishable.</summary>
    private async Task<Context> EnterAsync(string slug, CancellationToken ct)
    {
        var key = (slug ?? "").Trim().ToLowerInvariant();
        if (key.Length is 0 or > 60) throw new NotFoundException();
        var settings = await db.OnlineBookingSettings.IgnoreQueryFilters().AsNoTracking()
            .SingleOrDefaultAsync(x => x.Slug == key && x.Enabled, ct) ?? throw new NotFoundException();
        scope.Enter(settings.OrganizationId);
        var zoneId = await db.Organizations.AsNoTracking().Select(o => o.TimeZoneId).SingleAsync(ct);
        var clinic = await db.Clinics.AsNoTracking().SingleAsync(x => x.IsPrimary, ct);
        return new Context(settings.OrganizationId, settings, TimeZoneInfo.FindSystemTimeZoneById(zoneId), clinic);
    }

    /// <summary>The same dentist rule as the staff schedule.</summary>
    private async Task<List<UserRecord>> DentistsAsync(Guid organizationId, CancellationToken ct) =>
        (await users.ListAsync(organizationId, ct))
            .Where(DentistRule.IsBookable)
            .OrderBy(u => u.FullName, StringComparer.Ordinal).ThenBy(u => u.Id).ToList();

    /// <summary>Every free time of the day inside the lead time and the horizon, in time order.</summary>
    private async Task<IReadOnlyList<PublicSlotDto>> FreeAsync(Context c, DateOnly date, IReadOnlyList<UserRecord> dentists, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        if (date < c.FirstDate(now) || date > c.LastDate(now) || dentists.Count == 0) return [];
        var work = ClinicTime.WorkingHours(date, c.Clinic.WorkdayStart, c.Clinic.WorkdayEnd, c.Zone);
        var (from, to) = (work.Start, work.End);
        var ids = dentists.Select(d => d.Id).ToList();
        var visits = await db.Appointments.AsNoTracking()
            .Where(a => ids.Contains(a.DentistId) && a.StartsAt < to && a.EndsAt > from
                && a.Status != AppointmentStatus.Cancelled && a.Status != AppointmentStatus.NoShow)
            .Select(a => new { a.DentistId, a.StartsAt, a.EndsAt }).ToListAsync(ct);
        // A pending request softly holds its time on the public page for the configured period.
        var held = await BookingService.PendingHoldsAsync(db, c.Settings.HoldMinutes, now, from, to, ct);
        var busy = visits.Select(v => (v.DentistId, Time: new Interval(v.StartsAt, v.EndsAt)))
            .Concat(held.Select(h => (h.DentistId, Time: new Interval(h.StartsAt, h.StartsAt.AddMinutes(h.DurationMinutes)))))
            .ToLookup(v => v.DentistId, v => v.Time);

        // The lead time is applied by moving "now" forward; the unlimited result keeps every slot, not only the best ones.
        return SlotFinder.Find(new SlotSearch(c.Settings.DurationMinutes, c.Clinic.SlotMinutes, now.AddHours(c.Settings.LeadHours), int.MaxValue,
                [work], dentists.Select(d => new SlotDentist(d.Id, d.FullName, busy[d.Id].ToList())).ToList(), []))
            .OrderBy(s => s.StartsAt).ThenBy(s => s.DentistName, StringComparer.Ordinal)
            .Select(s => new PublicSlotDto(s.DentistId, s.StartsAt)).ToList();
    }

    private static ValidationFailedException Invalid(string field, string message) =>
        new(new Dictionary<string, string[]> { [field] = [message] });
}
