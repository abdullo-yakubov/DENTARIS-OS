using System.Security.Claims;
using Tabassum.Api.Security;
using Tabassum.Application.Messaging;
using Tabassum.Contracts;
using Tabassum.Domain.Security;

namespace Tabassum.Api.Endpoints;

public static class MessageEndpoints
{
    public static void MapMessageEndpoints(this IEndpointRouteBuilder app)
    {
        var messages = app.MapGroup("/api/messages");
        messages.MapGet("", (string? status, ClaimsPrincipal user, MessageService s, CancellationToken ct) => s.ListAsync(status, SeesFinance(user), ct))
            .RequirePermission(Permissions.AppointmentsRead);
        messages.MapPost("", (PrepareMessageRequest r, ClaimsPrincipal user, MessageService s, CancellationToken ct) => s.PrepareManualAsync(r, SeesFinance(user), ct))
            .RequirePermission(Permissions.AppointmentsWrite);
        messages.MapPost("/reminders/prepare", (MessageService s, CancellationToken ct) => s.PrepareRemindersAsync(ct))
            .RequirePermission(Permissions.AppointmentsWrite);
        messages.MapPost("/{id:guid}/status", async (Guid id, MessageStatusRequest r, ClaimsPrincipal user, MessageService s, CancellationToken ct) =>
        {
            await s.SetStatusAsync(id, r, SeesFinance(user), ct);
            return Results.NoContent();
        }).RequirePermission(Permissions.AppointmentsWrite);

        messages.MapGet("/consents/{patientId:guid}", (Guid patientId, MessageService s, CancellationToken ct) => s.GetConsentAsync(patientId, ct))
            .RequirePermission(Permissions.PatientsRead);
        messages.MapPost("/consents/{patientId:guid}", (Guid patientId, ConsentInput r, MessageService s, CancellationToken ct) => s.RecordConsentAsync(patientId, r, ct))
            .RequirePermission(Permissions.PatientsWrite);

        messages.MapGet("/templates", (MessageService s, CancellationToken ct) => s.TemplatesAsync(ct)).RequirePermission(Permissions.AppointmentsRead);
        messages.MapPut("/templates/{kind}/{language}", (string kind, string language, MessageTemplateInput r, MessageService s, CancellationToken ct) =>
            s.SaveTemplateAsync(kind, language, r, ct)).RequirePermission(Permissions.ClinicManage);
        messages.MapGet("/settings", (MessageService s, CancellationToken ct) => s.GetSettingsAsync(ct)).RequirePermission(Permissions.AppointmentsRead);
        messages.MapPut("/settings", (MessagingSettingsInput r, MessageService s, CancellationToken ct) => s.SaveSettingsAsync(r, ct))
            .RequirePermission(Permissions.ClinicManage);
    }

    private static bool SeesFinance(ClaimsPrincipal user) =>
        Permissions.ForRoles(user.FindAll(ClaimTypes.Role).Select(c => c.Value)).Contains(Permissions.FinanceRead);
}
