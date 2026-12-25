using Tabassum.Application.Abstractions;
using Microsoft.EntityFrameworkCore;

namespace Tabassum.Application.Scheduling;

/// <summary>"Today" as the clinic sees it: near midnight the UTC date is a different day.</summary>
public static class ClinicCalendar
{
    /// <summary>Time zone of the current organization.</summary>
    public static async Task<TimeZoneInfo> ZoneAsync(this IAppDbContext db, CancellationToken ct)
    {
        var id = await db.Organizations.AsNoTracking().Select(o => o.TimeZoneId).SingleOrDefaultAsync(ct) ?? throw new NotFoundException();
        return TimeZoneInfo.FindSystemTimeZoneById(id);
    }

    public static async Task<DateOnly> TodayAsync(this IAppDbContext db, TimeProvider clock, CancellationToken ct) =>
        ClinicTime.LocalDate(clock.GetUtcNow(), await db.ZoneAsync(ct));
}
