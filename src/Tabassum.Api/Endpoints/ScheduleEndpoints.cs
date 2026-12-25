using System.Security.Claims;
using Tabassum.Api.Security;
using Tabassum.Application.Scheduling;
using Tabassum.Contracts;
using Tabassum.Domain.Security;

namespace Tabassum.Api.Endpoints;

public static class ScheduleEndpoints
{
    public static void MapScheduleEndpoints(this IEndpointRouteBuilder app)
    {
        var schedule = app.MapGroup("/api/schedule").RequirePermission(Permissions.AppointmentsRead);
        schedule.MapGet("/day", (DateOnly? date, ScheduleService s, CancellationToken ct) => s.DayAsync(date, ct));
        schedule.MapGet("/slots", (int? durationMinutes, DateOnly? from, int? days, Guid? dentistId, Guid? chairId, int? limit, ScheduleService s, CancellationToken ct) =>
            s.SlotsAsync(durationMinutes, from, days, dentistId, chairId, limit, ct));
        schedule.MapGet("/candidates", (Guid dentistId, DateTimeOffset startsAt, int durationMinutes, ClaimsPrincipal user, ScheduleService s, CancellationToken ct) =>
            s.CandidatesAsync(dentistId, startsAt, durationMinutes,
                Permissions.ForRoles(user.FindAll(ClaimTypes.Role).Select(c => c.Value)).Contains(Permissions.ClinicalRead), ct));

        app.MapPut("/api/appointments/{id:guid}/schedule", (Guid id, RescheduleAppointmentRequest r, AppointmentService s, CancellationToken ct) =>
            s.RescheduleAsync(id, r, ct)).RequirePermission(Permissions.AppointmentsWrite);
    }
}
