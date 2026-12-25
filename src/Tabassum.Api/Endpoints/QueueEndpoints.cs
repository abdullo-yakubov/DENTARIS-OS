using Tabassum.Api.Security;
using Tabassum.Application.Scheduling;
using Tabassum.Contracts;
using Tabassum.Domain.Security;

namespace Tabassum.Api.Endpoints;

public static class QueueEndpoints
{
    public static void MapQueueEndpoints(this IEndpointRouteBuilder app)
    {
        var queue = app.MapGroup("/api/queue");
        queue.MapGet("", (QueueService s, CancellationToken ct) => s.GetAsync(ct)).RequirePermission(Permissions.AppointmentsRead);
        queue.MapGet("/places", (QueueService s, CancellationToken ct) => s.PlacesAsync(ct)).RequirePermission(Permissions.AppointmentsRead);
        queue.MapPost("/sync", (QueueService s, CancellationToken ct) => s.SyncAsync(ct)).RequirePermission(Permissions.AppointmentsWrite);
        queue.MapPost("/check-in", (QueueCheckInRequest r, QueueService s, CancellationToken ct) => s.CheckInAsync(r, ct)).RequirePermission(Permissions.AppointmentsWrite);

        var ticket = queue.MapGroup("/tickets/{id:guid}").RequirePermission(Permissions.AppointmentsWrite);
        ticket.MapPost("/call", async (Guid id, QueueCallRequest r, QueueService s, CancellationToken ct) => { await s.CallAsync(id, r, ct); return Results.NoContent(); });
        ticket.MapPost("/skip", async (Guid id, QueueService s, CancellationToken ct) => { await s.SkipAsync(id, ct); return Results.NoContent(); });
        ticket.MapPost("/return", async (Guid id, QueueService s, CancellationToken ct) => { await s.ReturnAsync(id, ct); return Results.NoContent(); });
        ticket.MapPost("/start", async (Guid id, QueueService s, CancellationToken ct) => { await s.StartAsync(id, ct); return Results.NoContent(); });
        ticket.MapPost("/finish", async (Guid id, QueueService s, CancellationToken ct) => { await s.FinishAsync(id, ct); return Results.NoContent(); });

        var board = queue.MapGroup("/board").RequirePermission(Permissions.ClinicManage);
        board.MapGet("", (QueueService s, CancellationToken ct) => s.GetBoardAsync(ct));
        board.MapPut("", (QueueBoardSettingsInput r, QueueService s, CancellationToken ct) => s.SaveBoardAsync(r, ct));
        board.MapPost("/token", (QueueService s, CancellationToken ct) => s.IssueTokenAsync(ct));
        board.MapDelete("/token", async (QueueService s, CancellationToken ct) => { await s.RevokeTokenAsync(ct); return Results.NoContent(); });

        app.MapGroup("/api/public/board/{token}").AllowAnonymous().RequireRateLimiting("public-read")
            .MapGet("", (string token, PublicQueueService s, CancellationToken ct) => s.GetAsync(token, ct));
    }
}
