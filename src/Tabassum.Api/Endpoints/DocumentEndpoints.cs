using System.Security.Claims;
using Tabassum.Api.Security;
using Tabassum.Application.Documents;
using Tabassum.Contracts;
using Tabassum.Domain.Security;

namespace Tabassum.Api.Endpoints;

public static class DocumentEndpoints
{
    public static void MapDocumentEndpoints(this IEndpointRouteBuilder app)
    {
        var templates = app.MapGroup("/api/document-templates").RequirePermission(Permissions.PatientsRead);
        templates.MapGet("/", async (DocumentService s, CancellationToken ct, bool includeArchived = false) =>
            Results.Ok(await s.ListTemplatesAsync(includeArchived, ct)));
        templates.MapGet("/placeholders", () => Results.Ok(DocumentService.Placeholders()));
        templates.MapPost("/", async (DocumentTemplateInput body, DocumentService s, CancellationToken ct) =>
            Results.Ok(await s.CreateTemplateAsync(body, ct))).RequirePermission(Permissions.ClinicManage);
        templates.MapPost("/starters", async (StarterTemplatesRequest body, DocumentService s, CancellationToken ct) =>
            Results.Ok(await s.AddStartersAsync(body, ct))).RequirePermission(Permissions.ClinicManage);
        templates.MapPut("/{id:guid}", async (Guid id, DocumentTemplateInput body, DocumentService s, CancellationToken ct) =>
            Results.Ok(await s.UpdateTemplateAsync(id, body, ct))).RequirePermission(Permissions.ClinicManage);
        templates.MapPost("/{id:guid}/approve", async (Guid id, ApproveTemplateRequest? body, DocumentService s, CancellationToken ct) =>
            Results.Ok(await s.ApproveTemplateAsync(id, body?.Version, ct))).RequirePermission(Permissions.ClinicalWrite);
        templates.MapPost("/{id:guid}/archive", async (Guid id, DocumentService s, CancellationToken ct) =>
            Results.Ok(await s.SetTemplateArchivedAsync(id, true, ct))).RequirePermission(Permissions.ClinicManage);
        templates.MapPost("/{id:guid}/restore", async (Guid id, DocumentService s, CancellationToken ct) =>
            Results.Ok(await s.SetTemplateArchivedAsync(id, false, ct))).RequirePermission(Permissions.ClinicManage);

        var patient = app.MapGroup("/api/patients/{patientId:guid}/documents").RequirePermission(Permissions.PatientsRead);
        patient.MapGet("/", async (Guid patientId, ClaimsPrincipal user, DocumentService s, CancellationToken ct) =>
            Results.Ok(await s.ListAsync(patientId, Clinical(user), ct)));
        patient.MapPost("/", async (Guid patientId, IssueDocumentRequest body, ClaimsPrincipal user, DocumentService s, CancellationToken ct) =>
            Results.Ok(await s.IssueAsync(patientId, body, Clinical(user), ct))).RequirePermission(Permissions.PatientsWrite);

        var documents = app.MapGroup("/api/documents").RequirePermission(Permissions.PatientsRead);
        documents.MapGet("/{id:guid}", async (Guid id, ClaimsPrincipal user, DocumentService s, CancellationToken ct) =>
            Results.Ok(await s.GetAsync(id, Clinical(user), ct)));
        documents.MapPost("/{id:guid}/sign", async (Guid id, SignDocumentRequest body, ClaimsPrincipal user, DocumentService s, CancellationToken ct) =>
            Results.Ok(await s.SignAsync(id, body, Clinical(user), ct))).RequirePermission(Permissions.PatientsWrite);
        documents.MapPost("/{id:guid}/reissue", async (Guid id, ReissueDocumentRequest body, ClaimsPrincipal user, DocumentService s, CancellationToken ct) =>
            Results.Ok(await s.ReissueAsync(id, body, Clinical(user), ct))).RequirePermission(Permissions.PatientsWrite);
        documents.MapPost("/{id:guid}/void", async (Guid id, VoidDocumentRequest body, ClaimsPrincipal user, DocumentService s, CancellationToken ct) =>
            Results.Ok(await s.VoidAsync(id, body, Clinical(user), ct))).RequirePermission(Permissions.PatientsWrite);
    }

    private static bool Clinical(ClaimsPrincipal user) =>
        Permissions.ForRoles(user.FindAll(ClaimTypes.Role).Select(c => c.Value)).Contains(Permissions.ClinicalRead);
}
