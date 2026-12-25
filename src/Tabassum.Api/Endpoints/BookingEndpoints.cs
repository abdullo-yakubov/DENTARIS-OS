using Tabassum.Api.Security;
using Tabassum.Application.Scheduling;
using Tabassum.Contracts;
using Tabassum.Domain.Security;

namespace Tabassum.Api.Endpoints;

public static class BookingEndpoints
{
    public static void MapBookingEndpoints(this IEndpointRouteBuilder app)
    {
        var settings = app.MapGroup("/api/booking/settings").RequirePermission(Permissions.ClinicManage);
        settings.MapGet("", (BookingService s, CancellationToken ct) => s.GetSettingsAsync(ct));
        settings.MapPut("", (BookingSettingsInput body, BookingService s, CancellationToken ct) => s.SaveSettingsAsync(body, ct));

        var requests = app.MapGroup("/api/booking/requests").RequirePermission(Permissions.AppointmentsRead);
        requests.MapGet("", (string? status, int? skip, int? take, BookingService s, CancellationToken ct) => s.ListAsync(status, skip, take, ct));
        requests.MapGet("/count", (BookingService s, CancellationToken ct) => s.CountAsync(ct));
        requests.MapPost("/{id:guid}/confirm", (Guid id, ConfirmBookingRequest body, BookingService s, CancellationToken ct) => s.ConfirmAsync(id, body, ct))
            .RequirePermission(Permissions.AppointmentsWrite).RequirePermission(Permissions.PatientsWrite);
        requests.MapPost("/{id:guid}/decline", (Guid id, DeclineBookingRequest body, BookingService s, CancellationToken ct) => s.DeclineAsync(id, body, ct))
            .RequirePermission(Permissions.AppointmentsWrite);

        app.MapGet("/api/booking/holds", (DateTimeOffset from, DateTimeOffset to, Guid? dentistId, BookingService s, CancellationToken ct) =>
                s.HoldsAsync(from, to, dentistId, ct))
            .RequirePermission(Permissions.AppointmentsRead);

        // Anonymous by design: the service resolves the organization from an enabled slug. CSRF still applies to the POST.
        var open = app.MapGroup("/api/public/booking/{slug}").AllowAnonymous();
        open.MapGet("", (string slug, PublicBookingService s, CancellationToken ct) => s.InfoAsync(slug, ct))
            .RequireRateLimiting("public-read");
        open.MapGet("/slots", (string slug, DateOnly? date, Guid? dentistId, PublicBookingService s, CancellationToken ct) => s.SlotsAsync(slug, date, dentistId, ct))
            .RequireRateLimiting("public-read");
        open.MapPost("/requests", async (string slug, PublicBookingInput body, PublicBookingService s, CancellationToken ct) =>
                Results.Json(await s.SubmitAsync(slug, body, ct), statusCode: StatusCodes.Status201Created))
            .RequireRateLimiting("public-write");
    }
}
