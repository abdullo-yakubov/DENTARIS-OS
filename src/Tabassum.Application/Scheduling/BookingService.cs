using System.Linq.Expressions;
using System.Text;
using Tabassum.Application.Abstractions;
using Tabassum.Contracts;
using Tabassum.Domain.Patients;
using Tabassum.Domain.Scheduling;
using Microsoft.EntityFrameworkCore;
using Tabassum.Application.Patients;

namespace Tabassum.Application.Scheduling;

/// <summary>Staff side of online booking: settings and the inbox of requests.</summary>
public sealed class BookingService(IAppDbContext db, IUserDirectory users, ITenantContext tenant, IAuditWriter audit, TimeProvider clock,
    PatientService patients, AppointmentService appointments)
{
    public const int DefaultPageSize = 50;
    public const int MaxPageSize = 200;
    private const int MaxMatches = 5;
    /// <summary>Longest visit a request can have (see the settings check).</summary>
    private const int MaxVisitMinutes = 240;
    private const string Handled = "The request has already been handled.";
    private const string HandledCode = "booking.handled";

    public async Task<BookingSettingsDto> GetSettingsAsync(CancellationToken ct)
    {
        var s = await db.OnlineBookingSettings.SingleOrDefaultAsync(ct);
        if (s is not null) return Map(s);
        var name = await db.Organizations.AsNoTracking().Select(o => o.Name).SingleAsync(ct);
        var slug = SuggestSlug(name);
        if (await SlugTakenAsync(slug, ct)) slug = $"{slug}-{Guid.NewGuid().ToString("N")[..6]}";
        var draft = OnlineBookingSettings.Create(slug);
        return new BookingSettingsDto(slug, false, draft.DurationMinutes, draft.HorizonDays, draft.LeadHours, draft.Message, 0, draft.HoldMinutes);
    }

    public async Task<BookingSettingsDto> SaveSettingsAsync(BookingSettingsInput r, CancellationToken ct)
    {
        var slug = (r.Slug ?? "").Trim().ToLowerInvariant();
        new Validator()
            .Required(slug, nameof(r.Slug), 60)
            .Check(r.DurationMinutes is >= 10 and <= 240, nameof(r.DurationMinutes), "Between 10 and 240.")
            .Check(r.HorizonDays is >= 1 and <= 60, nameof(r.HorizonDays), "Between 1 and 60.")
            .Check(r.LeadHours is >= 0 and <= 168, nameof(r.LeadHours), "Between 0 and 168.")
            .Check(r.HoldMinutes is null or (>= 0 and <= 1440), nameof(r.HoldMinutes), "Between 0 and 1440.")
            .Optional(r.Message, nameof(r.Message), 500)
            .ThrowIfInvalid();

        var s = await db.OnlineBookingSettings.SingleOrDefaultAsync(ct);
        var isNew = s is null;
        // The version the editor saw must still be the stored one (0 = nothing was stored yet).
        if (r.Version != (s is null ? 0u : Version(s))) throw new ConflictException("The settings were changed by someone else.", "booking.settings_changed");
        try
        {
            s ??= OnlineBookingSettings.Create(slug);
            s.Update(slug, r.Enabled, r.DurationMinutes, r.HorizonDays, r.LeadHours, r.Message, r.HoldMinutes ?? s.HoldMinutes);
        }
        catch (ArgumentException e)
        {
            throw new ValidationFailedException(new Dictionary<string, string[]> { [e.ParamName ?? nameof(r.Slug)] = ["Invalid value."] });
        }
        if (await SlugTakenAsync(slug, ct)) throw new ConflictException("This address is already taken.", "booking.slug_taken");
        if (isNew) db.OnlineBookingSettings.Add(s);
        audit.Record("booking.settings_updated", nameof(OnlineBookingSettings), s.Id.ToString());
        await db.SaveChangesAsync(ct);
        return Map(s);
    }

    /// <summary>New requests wait in arrival order; history shows the latest decisions first.</summary>
    public async Task<BookingRequestPageDto> ListAsync(string? status, int? skip, int? take, CancellationToken ct)
    {
        BookingRequestStatus? wanted = null;
        if (!string.IsNullOrWhiteSpace(status))
        {
            if (!Enum.TryParse<BookingRequestStatus>(status, true, out var parsed) || !Enum.IsDefined(parsed))
                throw new ValidationFailedException(new Dictionary<string, string[]> { [nameof(status)] = ["Invalid value."] });
            wanted = parsed;
        }

        var size = Math.Clamp(take ?? DefaultPageSize, 1, MaxPageSize);
        var query = db.BookingRequests.AsNoTracking();
        if (wanted is { } only) query = query.Where(x => x.Status == only);
        // One row more than the page tells whether anything is left.
        var rows = await query
            .OrderBy(x => x.Status == BookingRequestStatus.New ? 0 : 1)
            .ThenBy(x => x.Status == BookingRequestStatus.New ? (DateTimeOffset?)x.CreatedAt : null)
            .ThenByDescending(x => x.HandledAt).ThenBy(x => x.Id)
            .Skip(Math.Max(skip ?? 0, 0)).Take(size + 1).ToListAsync(ct);
        var hasMore = rows.Count > size;
        if (hasMore) rows.RemoveAt(size);
        return new BookingRequestPageDto(await ToDtosAsync(rows, ct), hasMore);
    }

    /// <summary>Unexpired holds of pending public requests overlapping the period: a warning for staff, never a block.</summary>
    public async Task<IReadOnlyList<BookingHoldDto>> HoldsAsync(DateTimeOffset from, DateTimeOffset to, Guid? dentistId, CancellationToken ct)
    {
        if (to <= from || to - from > TimeSpan.FromDays(31))
            throw new ValidationFailedException(new Dictionary<string, string[]> { [nameof(to)] = ["Invalid period."] });
        var hold = await HoldMinutesAsync(ct);
        var held = await PendingHoldsAsync(db, hold, clock.GetUtcNow(), from.ToUniversalTime(), to.ToUniversalTime(), ct);
        return held.Where(x => dentistId == null || x.DentistId == dentistId).OrderBy(x => x.StartsAt)
            .Select(x => new BookingHoldDto(x.Id, x.DentistId, x.StartsAt, x.DurationMinutes, x.CreatedAt.AddMinutes(hold))).ToList();
    }

    /// <summary>
    /// Pending requests whose soft hold has not expired and that overlap [from, to). Expiry is a comparison with the
    /// request time, so no background job is needed. Arguments must be UTC.
    /// </summary>
    internal static async Task<List<BookingRequest>> PendingHoldsAsync(IAppDbContext db, int holdMinutes, DateTimeOffset now,
        DateTimeOffset from, DateTimeOffset to, CancellationToken ct)
    {
        if (holdMinutes <= 0) return [];
        var cutoff = now.AddMinutes(-holdMinutes);
        var earliest = from.AddMinutes(-MaxVisitMinutes);
        var rows = await db.BookingRequests.AsNoTracking()
            .Where(x => x.Status == BookingRequestStatus.New && x.CreatedAt > cutoff && x.StartsAt < to && x.StartsAt > earliest)
            .ToListAsync(ct);
        return rows.Where(x => x.StartsAt.AddMinutes(x.DurationMinutes) > from).ToList();
    }

    private async Task<int> HoldMinutesAsync(CancellationToken ct) =>
        await db.OnlineBookingSettings.AsNoTracking().Select(s => (int?)s.HoldMinutes).SingleOrDefaultAsync(ct)
        ?? OnlineBookingSettings.DefaultHoldMinutes;

    public async Task<BookingRequestCountDto> CountAsync(CancellationToken ct) =>
        new(await db.BookingRequests.CountAsync(x => x.Status == BookingRequestStatus.New, ct));

    /// <summary>Appointment, optional new patient and the request change together or not at all.</summary>
    public async Task<BookingRequestDto> ConfirmAsync(Guid id, ConfirmBookingRequest r, CancellationToken ct)
    {
        var by = tenant.UserId ?? throw new ForbiddenException();
        await using var tx = await db.BeginTransactionAsync(ct);
        var request = await db.BookingRequests.SingleOrDefaultAsync(x => x.Id == id, ct) ?? throw new NotFoundException();
        if (request.Status != BookingRequestStatus.New) throw new ConflictException(Handled, HandledCode);
        var startsAt = (r.StartsAt ?? request.StartsAt).ToUniversalTime();
        if (startsAt <= clock.GetUtcNow()) throw new ConflictException("The requested time has passed. Choose another time.", "booking.time_passed");

        var patientId = r.PatientId ?? (await patients.CreateAsync(
            new PatientInput(request.LastName, request.FirstName, null, null, null, request.Phone, null, null, null), ct)).Patient.Id;
        var appointment = await appointments.CreateAsync(
            new CreateAppointmentRequest(patientId, r.DentistId ?? request.DentistId, startsAt, request.DurationMinutes, request.Comment), ct);

        try { request.Confirm(patientId, appointment.Id, by, clock.GetUtcNow()); }
        catch (InvalidOperationException) { throw new ConflictException(Handled, HandledCode); }
        audit.Record("booking.confirmed", nameof(BookingRequest), id.ToString());
        await db.SaveChangesAsync(ct); // a concurrent decision changes xmin -> ConflictException, everything rolls back
        await tx.CommitAsync(ct);
        return (await ToDtosAsync([request], ct))[0];
    }

    public async Task<BookingRequestDto> DeclineAsync(Guid id, DeclineBookingRequest r, CancellationToken ct)
    {
        var by = tenant.UserId ?? throw new ForbiddenException();
        new Validator().Required(r.Reason, nameof(r.Reason), 500).ThrowIfInvalid();
        var request = await db.BookingRequests.SingleOrDefaultAsync(x => x.Id == id, ct) ?? throw new NotFoundException();
        try { request.Decline(r.Reason!.Trim(), by, clock.GetUtcNow()); }
        catch (InvalidOperationException) { throw new ConflictException(Handled, HandledCode); }
        audit.Record("booking.declined", nameof(BookingRequest), id.ToString());
        await db.SaveChangesAsync(ct);
        return (await ToDtosAsync([request], ct))[0];
    }

    /// <summary>Latin address suggestion from the organization name (Russian and Tajik letters are transliterated).</summary>
    public static string SuggestSlug(string name)
    {
        var slug = new StringBuilder();
        foreach (var c in name.ToLowerInvariant())
        {
            if (c is >= 'a' and <= 'z' or >= '0' and <= '9') slug.Append(c);
            else if (Letters.TryGetValue(c, out var latin)) slug.Append(latin);
            else if (slug.Length > 0 && slug[^1] != '-') slug.Append('-');
        }
        var result = slug.ToString().Trim('-');
        if (result.Length > 50) result = result[..50].TrimEnd('-');
        return result.Length >= 3 ? result : "clinic";
    }

    private static readonly Dictionary<char, string> Letters = new()
    {
        ['а'] = "a", ['б'] = "b", ['в'] = "v", ['г'] = "g", ['д'] = "d", ['е'] = "e", ['ё'] = "yo", ['ж'] = "zh", ['з'] = "z",
        ['и'] = "i", ['й'] = "y", ['к'] = "k", ['л'] = "l", ['м'] = "m", ['н'] = "n", ['о'] = "o", ['п'] = "p", ['р'] = "r",
        ['с'] = "s", ['т'] = "t", ['у'] = "u", ['ф'] = "f", ['х'] = "kh", ['ц'] = "ts", ['ч'] = "ch", ['ш'] = "sh", ['щ'] = "sh",
        ['ы'] = "y", ['э'] = "e", ['ю'] = "yu", ['я'] = "ya", ['ғ'] = "gh", ['ӣ'] = "i", ['қ'] = "q", ['ӯ'] = "u", ['ҳ'] = "h", ['ҷ'] = "j",
    };

    private Task<bool> SlugTakenAsync(string slug, CancellationToken ct)
    {
        var org = tenant.RequireOrganization();
        // Addresses are unique across all organizations; only the existence of the row is read.
        return db.OnlineBookingSettings.IgnoreQueryFilters().AnyAsync(x => x.Slug == slug && x.OrganizationId != org, ct);
    }

    private uint Version(OnlineBookingSettings s) => db.OnlineBookingSettings.Entry(s).Property<uint>("xmin").CurrentValue;

    private BookingSettingsDto Map(OnlineBookingSettings s) =>
        new(s.Slug, s.Enabled, s.DurationMinutes, s.HorizonDays, s.LeadHours, s.Message, Version(s), s.HoldMinutes);

    private async Task<IReadOnlyList<BookingRequestDto>> ToDtosAsync(IReadOnlyList<BookingRequest> rows, CancellationToken ct)
    {
        if (rows.Count == 0) return [];
        var names = (await users.ListAsync(tenant.RequireOrganization(), ct)).ToDictionary(u => u.Id, u => u.FullName);
        var fresh = rows.Where(x => x.Status == BookingRequestStatus.New).ToList();
        var busy = new List<(Guid DentistId, DateTimeOffset Start, DateTimeOffset End)>();
        var matches = new List<(string Digits, BookingPatientMatchDto Match)>();
        var now = clock.GetUtcNow();
        var hold = 0;
        List<BookingRequest> held = [];
        if (fresh.Count > 0)
        {
            var from = fresh.Min(x => x.StartsAt);
            var to = fresh.Max(x => x.StartsAt.AddMinutes(x.DurationMinutes));
            hold = await HoldMinutesAsync(ct);
            held = await PendingHoldsAsync(db, hold, now, from, to, ct);
            var visits = await db.Appointments.AsNoTracking()
                .Where(a => a.StartsAt < to && a.EndsAt > from && a.Status != AppointmentStatus.Cancelled && a.Status != AppointmentStatus.NoShow)
                .Select(a => new { a.DentistId, a.StartsAt, a.EndsAt }).ToListAsync(ct);
            busy.AddRange(visits.Select(v => (v.DentistId, v.StartsAt, v.EndsAt)));

            var found = await db.Patients.AsNoTracking().Where(p => !p.IsArchived)
                .Where(PhoneEndsWithAny(fresh.Select(x => PhoneTail(x.PhoneDigits)).Distinct())).OrderBy(p => p.Number).ToListAsync(ct);
            matches.AddRange(found.Select(p => (PatientSearch.NormalizePhone(p.Phone),
                new BookingPatientMatchDto(p.Id, p.Number, $"{p.LastName} {p.FirstName} {p.MiddleName}".Trim()))));
        }

        return rows.Select(x =>
        {
            var isNew = x.Status == BookingRequestStatus.New;
            var end = x.StartsAt.AddMinutes(x.DurationMinutes);
            bool? free = isNew
                ? x.StartsAt > now && !busy.Any(b => b.DentistId == x.DentistId && b.Start < end && b.End > x.StartsAt)
                : null;
            return new BookingRequestDto(x.Id, x.Reference, x.Status.ToString(), x.DentistId, names.GetValueOrDefault(x.DentistId, ""),
                x.StartsAt, x.DurationMinutes, x.LastName, x.FirstName, x.Phone, x.Comment, x.CreatedAt, free,
                isNew ? matches.Where(m => PhoneTail(m.Digits) == PhoneTail(x.PhoneDigits)).Select(m => m.Match).Take(MaxMatches).ToList() : [],
                x.PatientId, x.AppointmentId, x.DeclineReason,
                x.HandledById is { } by ? names.GetValueOrDefault(by) : null, x.HandledAt,
                isNew && hold > 0 && x.CreatedAt.AddMinutes(hold) > now ? x.CreatedAt.AddMinutes(hold) : null,
                isNew && held.Any(h => h.Id != x.Id && h.DentistId == x.DentistId && h.StartsAt < end && h.StartsAt.AddMinutes(h.DurationMinutes) > x.StartsAt));
        }).ToList();
    }

    /// <summary>Subscriber part of a number: "+992 90…" and "90…" are the same phone (Tajik national numbers have 9 digits).</summary>
    public static string PhoneTail(string digits) => digits.Length > 9 ? digits[^9..] : digits;

    /// <summary>One query for all phones. SearchText ends with the phone digits; the exact comparison happens afterwards.</summary>
    private static Expression<Func<Patient, bool>> PhoneEndsWithAny(IEnumerable<string> phones)
    {
        var p = Expression.Parameter(typeof(Patient), "p");
        var text = Expression.Property(p, nameof(Patient.SearchText));
        var endsWith = typeof(string).GetMethod(nameof(string.EndsWith), [typeof(string)])!;
        var body = phones.Select(x => (Expression)Expression.Call(text, endsWith, Expression.Constant(x)))
            .Aggregate(Expression.OrElse);
        return Expression.Lambda<Func<Patient, bool>>(body, p);
    }
}
