using System.Security.Claims;
using Tabassum.Api.Security;
using Tabassum.Application;
using Tabassum.Application.Inventory;
using Tabassum.Application.Tasks;
using Tabassum.Contracts;
using Tabassum.Domain.Security;

namespace Tabassum.Api.Endpoints;

public static class CareTasksEndpoints
{
    public static void MapCareTasksEndpoints(this IEndpointRouteBuilder app)
    {
        // Any signed-in person; what they see is decided per task kind inside the service.
        var tasks = app.MapGroup("/api/tasks").RequireAuthorization();
        tasks.MapGet("/", (string? view, bool? mine, string? kind, Guid? assigneeId, Guid? patientId, int? take, ClaimsPrincipal user, CareTaskService s, CancellationToken ct) =>
            s.ListAsync(Viewer(user), new CareTaskQuery(view, mine ?? false, kind, assigneeId, patientId, take), ct));
        tasks.MapGet("/count", (ClaimsPrincipal user, CareTaskService s, CancellationToken ct) => s.BadgeAsync(Viewer(user), ct));
        tasks.MapGet("/assignees", (CareTaskService s, CancellationToken ct) => s.AssigneesAsync(ct));
        tasks.MapGet("/{id:guid}", (Guid id, ClaimsPrincipal user, CareTaskService s, CancellationToken ct) => s.GetAsync(Viewer(user), id, ct));
        tasks.MapPost("/", async (CareTaskInput r, ClaimsPrincipal user, CareTaskService s, CancellationToken ct) =>
        {
            var created = await s.CreateAsync(Viewer(user), r, ct);
            return Results.Created($"/api/tasks/{created.Id}", created);
        });
        tasks.MapPost("/{id:guid}/start", (Guid id, CareTaskVersionRequest r, ClaimsPrincipal user, CareTaskService s, CancellationToken ct) => s.StartAsync(Viewer(user), id, r, ct));
        tasks.MapPost("/{id:guid}/done", (Guid id, CareTaskVersionRequest r, ClaimsPrincipal user, CareTaskService s, CancellationToken ct) => s.CompleteAsync(Viewer(user), id, r, ct));
        tasks.MapPost("/{id:guid}/cancel", (Guid id, CareTaskVersionRequest r, ClaimsPrincipal user, CareTaskService s, CancellationToken ct) => s.CancelAsync(Viewer(user), id, r, ct));
        tasks.MapPost("/{id:guid}/reopen", (Guid id, CareTaskVersionRequest r, ClaimsPrincipal user, CareTaskService s, CancellationToken ct) => s.ReopenAsync(Viewer(user), id, r, ct));
        tasks.MapPost("/{id:guid}/snooze", (Guid id, CareTaskSnoozeRequest r, ClaimsPrincipal user, CareTaskService s, CancellationToken ct) => s.SnoozeAsync(Viewer(user), id, r, ct));
        tasks.MapPost("/{id:guid}/assign", (Guid id, CareTaskAssignRequest r, ClaimsPrincipal user, CareTaskService s, CancellationToken ct) => s.AssignAsync(Viewer(user), id, r, ct));
        tasks.MapPost("/{id:guid}/comments", async (Guid id, CareTaskCommentRequest r, ClaimsPrincipal user, CareTaskService s, CancellationToken ct) =>
        {
            await s.CommentAsync(Viewer(user), id, r, ct);
            return Results.NoContent();
        });
        tasks.MapPost("/bulk", (CareTaskBulkRequest r, ClaimsPrincipal user, CareTaskService s, CancellationToken ct) => s.BulkAsync(Viewer(user), r, ct));

        tasks.MapGet("/rules", (CareTaskService s, CancellationToken ct) => s.RulesAsync(ct)).RequirePermission(Permissions.ClinicManage);
        tasks.MapPut("/rules/{kind}", (string kind, CareRuleInput r, CareTaskService s, CancellationToken ct) => s.SaveRuleAsync(kind, r, ct)).RequirePermission(Permissions.ClinicManage);
        tasks.MapPost("/rules/preview", (CareRulePreviewRequest r, ClaimsPrincipal user, CareTaskService s, CancellationToken ct) => s.PreviewAsync(Viewer(user), r, ct)).RequirePermission(Permissions.ClinicManage);
        tasks.MapPost("/run", (ClaimsPrincipal user, CareTaskService s, CancellationToken ct) => s.RunAsync(Viewer(user), ct)).RequirePermission(Permissions.ClinicManage);

        // Traceability. Reading: inventory.read or clinical.read. Linking: inventory.write or clinical.write (the person at
        // the chair or the person who keeps the sterilisation journal). Recalling a cycle: inventory.write.
        var sterile = app.MapGroup("/api/sterilization").RequireAuthorization();
        sterile.MapGet("/cycles", (Guid? appointmentId, ClaimsPrincipal user, SterilizationLinkService s, CancellationToken ct) =>
        {
            Require(user, Permissions.InventoryRead, Permissions.ClinicalRead);
            return s.CyclesAsync(appointmentId, ct);
        });
        sterile.MapGet("/alerts", (SterilizationLinkService s, CancellationToken ct) => s.AlertsAsync(ct)).RequirePermission(Permissions.InventoryRead);
        sterile.MapGet("/visits/{appointmentId:guid}", (Guid appointmentId, ClaimsPrincipal user, SterilizationLinkService s, CancellationToken ct) =>
        {
            Require(user, Permissions.InventoryRead, Permissions.ClinicalRead);
            return s.ForVisitAsync(appointmentId, ct);
        });
        sterile.MapPost("/visits/{appointmentId:guid}", (Guid appointmentId, SterilizationLinkRequest r, ClaimsPrincipal user, SterilizationLinkService s, CancellationToken ct) =>
        {
            Require(user, Permissions.InventoryWrite, Permissions.ClinicalWrite);
            return s.LinkAsync(appointmentId, r, ct);
        });
        sterile.MapPost("/uses/{id:guid}/cancel", (Guid id, SterilizationReasonRequest r, ClaimsPrincipal user, SterilizationLinkService s, CancellationToken ct) =>
        {
            Require(user, Permissions.InventoryWrite, Permissions.ClinicalWrite);
            return s.CancelAsync(id, r, ct);
        });
        sterile.MapPost("/cycles/{id:guid}/recall", async (Guid id, SterilizationReasonRequest r, SterilizationLinkService s, CancellationToken ct) =>
        {
            await s.RecallAsync(id, r, ct);
            return Results.NoContent();
        }).RequirePermission(Permissions.InventoryWrite);
        sterile.MapGet("/cycles/{id:guid}/exposure", (Guid id, ClaimsPrincipal user, SterilizationLinkService s, CancellationToken ct) =>
            s.ExposureAsync(id, Granted(user).Contains(Permissions.PatientsRead), ct)).RequirePermission(Permissions.InventoryRead);
    }

    private static IReadOnlySet<string> Granted(ClaimsPrincipal user) =>
        Permissions.ForRoles(user.FindAll(ClaimTypes.Role).Select(c => c.Value));

    private static TaskViewer Viewer(ClaimsPrincipal user) => new(
        Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : throw new ForbiddenException("No user in context."),
        Granted(user), user.FindAll(ClaimTypes.Role).Select(c => c.Value).ToList());

    private static void Require(ClaimsPrincipal user, params string[] anyOf)
    {
        var granted = Granted(user);
        if (!anyOf.Any(granted.Contains)) throw new ForbiddenException();
    }
}
