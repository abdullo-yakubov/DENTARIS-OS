using System.Text.RegularExpressions;
using Dentalis.Application.Abstractions;
using Dentalis.Contracts;
using Dentalis.Domain.Scheduling;
using Dentalis.Domain.Security;
using Microsoft.EntityFrameworkCore;

namespace Dentalis.Application.Services;

/// <summary>
/// User profiles. A user edits only their own; viewing somebody else's is authorized at the endpoint and limited to the organization.
/// Statistics are plain counts from the database and never contain clinical data.
/// </summary>
public sealed partial class ProfileService(IAppDbContext db, IUserDirectory users, ITenantContext tenant, IAuditWriter audit, TimeProvider clock)
{
    public static readonly IReadOnlyList<string> Colors = ["teal", "blue", "violet", "rose", "amber", "slate"];
    public static readonly IReadOnlyList<string> Languages = ["ru", "tg", "en"];
    private static readonly DateOnly EarliestWorkingSince = new(1950, 1, 1);

    [GeneratedRegex(@"^\+?[0-9 ().\-]+$")]
    private static partial Regex PhoneCharacters();

    public Task<ProfileDto> GetOwnAsync(CancellationToken ct) => BuildAsync(RequireUser(), own: true, ct);

    public Task<ProfileDto> GetAsync(Guid userId, CancellationToken ct) => BuildAsync(userId, own: false, ct);

    public async Task<ProfileDto> UpdateOwnAsync(UpdateProfileRequest r, CancellationToken ct)
    {
        var userId = RequireUser();
        var org = tenant.RequireOrganization();
        var fields = new ProfileFields(Clean(r.JobTitle), Clean(r.Specialization), Clean(r.Phone), Clean(r.Bio),
            Clean(r.Color), Clean(r.Language), r.WorkingSince);
        var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(clock.GetUtcNow(), await ZoneAsync(ct)).DateTime);
        new Validator()
            .Required(r.FullName, nameof(r.FullName))
            .Optional(fields.JobTitle, nameof(r.JobTitle), 100)
            .Optional(fields.Specialization, nameof(r.Specialization), 100)
            .Optional(fields.Phone, nameof(r.Phone), 40)
            .Check(fields.Phone is null || (PhoneCharacters().IsMatch(fields.Phone) && fields.Phone.Count(char.IsAsciiDigit) >= 3), nameof(r.Phone), "Invalid phone number.")
            .Optional(fields.Bio, nameof(r.Bio), 1000)
            .Check(fields.Color is null || Colors.Contains(fields.Color), nameof(r.Color), "Unsupported colour.")
            .Check(fields.Language is null || Languages.Contains(fields.Language), nameof(r.Language), "Unsupported language.")
            .Check(fields.WorkingSince is null || (fields.WorkingSince >= EarliestWorkingSince && fields.WorkingSince <= today), nameof(r.WorkingSince), "Must be a past date.")
            .ThrowIfInvalid();

        // Recorded first so that the directory's save commits the change and its audit entry together.
        audit.Record("profile.updated", "User", userId.ToString());
        await users.UpdateProfileAsync(org, userId, r.FullName.Trim(), fields, ct);
        return await BuildAsync(userId, own: true, ct);
    }

    private Guid RequireUser() => tenant.UserId ?? throw new ForbiddenException();

    private static string? Clean(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    private async Task<ProfileDto> BuildAsync(Guid userId, bool own, CancellationToken ct)
    {
        var p = await users.FindProfileAsync(tenant.RequireOrganization(), userId, ct) ?? throw new NotFoundException();
        var granted = Permissions.ForRoles(p.User.Roles);
        var f = p.Fields;
        return new ProfileDto(p.User.Id, p.User.Email, p.User.FullName, p.User.Roles, own ? [.. granted.Order()] : null,
            f.JobTitle, f.Specialization, f.Phone, f.Bio, f.Color, f.Language, f.WorkingSince, p.MfaEnabled, p.CreatedAt,
            await StatsAsync(userId, granted, ct));
    }

    /// <summary>What is counted follows what the viewed person can do, not what the viewer can do.</summary>
    private async Task<IReadOnlyList<ProfileStatDto>> StatsAsync(Guid userId, IReadOnlySet<string> granted, CancellationToken ct)
    {
        var zone = await ZoneAsync(ct);
        var today = TimeZoneInfo.ConvertTime(clock.GetUtcNow(), zone).Date;
        var month = new DateTime(today.Year, today.Month, 1);
        DateTimeOffset dayFrom = Instant(today, zone), dayTo = Instant(today.AddDays(1), zone);
        DateTimeOffset monthFrom = Instant(month, zone), monthTo = Instant(month.AddMonths(1), zone);

        var active = db.Appointments.AsNoTracking()
            .Where(a => a.Status != AppointmentStatus.Cancelled && a.Status != AppointmentStatus.NoShow);
        var mine = active.Where(a => a.DentistId == userId);
        // A user who treats patients. Someone who also manages staff (the owner) counts as one only once they have visits.
        var treats = granted.Contains(Permissions.ClinicalWrite)
            && (!granted.Contains(Permissions.UsersManage) || await mine.AnyAsync(ct));

        var stats = new List<ProfileStatDto>();
        if (treats)
        {
            stats.Add(new("visitsToday", await mine.CountAsync(a => a.StartsAt >= dayFrom && a.StartsAt < dayTo, ct)));
            stats.Add(new("visitsMonth", await mine.CountAsync(a => a.StartsAt >= monthFrom && a.StartsAt < monthTo, ct)));
            stats.Add(new("completedMonth", await mine.CountAsync(a => a.Status == AppointmentStatus.Completed && a.StartsAt >= monthFrom && a.StartsAt < monthTo, ct)));
            stats.Add(new("patientsSeen", await mine.Where(a => a.Status == AppointmentStatus.Completed).Select(a => a.PatientId).Distinct().CountAsync(ct)));
        }
        else
        {
            if (granted.Contains(Permissions.AppointmentsRead))
                stats.Add(new("clinicVisitsToday", await active.CountAsync(a => a.StartsAt >= dayFrom && a.StartsAt < dayTo, ct)));
            if (granted.Contains(Permissions.AppointmentsWrite))
                stats.Add(new("waitlistWaiting", await db.Waitlist.CountAsync(w => w.Status == WaitlistStatus.Waiting, ct)));
            if (granted.Contains(Permissions.PatientsRead))
                stats.Add(new("activePatients", await db.Patients.CountAsync(x => !x.IsArchived, ct)));
        }
        if (granted.Contains(Permissions.UsersManage))
            stats.Add(new("activeStaff", (await users.ListAsync(tenant.RequireOrganization(), ct)).Count(u => u.IsActive)));
        return stats;
    }

    private async Task<TimeZoneInfo> ZoneAsync(CancellationToken ct)
    {
        var id = await db.Organizations.AsNoTracking().Select(o => o.TimeZoneId).SingleOrDefaultAsync(ct);
        return id is not null && TimeZoneInfo.TryFindSystemTimeZoneById(id, out var zone) ? zone : TimeZoneInfo.Utc;
    }

    /// <summary>The UTC instant of a local midnight (moved forward when a clock change skips it).</summary>
    private static DateTimeOffset Instant(DateTime local, TimeZoneInfo zone) =>
        new(TimeZoneInfo.ConvertTimeToUtc(zone.IsInvalidTime(local) ? local.AddHours(1) : local, zone), TimeSpan.Zero);
}
