using Tabassum.Api.Security;
using Tabassum.Application.Documents;
using Tabassum.Application.Patients;
using Tabassum.Contracts;
using Tabassum.Domain.Security;

namespace Tabassum.Api.Endpoints;

public static class PatientMergeEndpoints
{
    public static void MapPatientMergeEndpoints(this IEndpointRouteBuilder app)
    {
        var merge = app.MapGroup("/api/patients/merge").RequirePermission(Permissions.PatientsMerge);
        merge.MapGet("/candidates", (PatientMergeService s, CancellationToken ct, int page = 1, int pageSize = 20) => s.CandidatesAsync(page, pageSize, ct));
        merge.MapGet("/compare", (Guid master, Guid merged, PatientMergeService s, CancellationToken ct) => s.CompareAsync(master, merged, ct));
        merge.MapGet("/history", (PatientMergeService s, CancellationToken ct, int page = 1, int pageSize = 20) => s.HistoryAsync(page, pageSize, ct));
        merge.MapPost("/", (MergePatientsRequest request, PatientMergeService s, CancellationToken ct) => s.MergeAsync(request, ct));
        merge.MapPost("/dismiss", async (DismissDuplicateRequest request, PatientMergeService s, CancellationToken ct) =>
        {
            await s.DismissAsync(request.PatientAId, request.PatientBId, ct);
            return Results.NoContent();
        });
        merge.MapPost("/{id:guid}/undo", (Guid id, UndoMergeRequest request, PatientMergeService s, CancellationToken ct) => s.UndoAsync(id, request.Reason, ct));

        app.MapGroup("/api/patients/{id:guid}/merge-info").RequirePermission(Permissions.PatientsRead)
            .MapGet("/", (Guid id, PatientMergeService s, CancellationToken ct) => s.InfoAsync(id, ct));

        app.MapGroup("/api/patients/{patientId:guid}/files").RequirePermission(Permissions.ClinicalWrite)
            .MapPut("/{id:guid}", (Guid patientId, Guid id, UpdateFileRequest request, FileService s, CancellationToken ct) => s.UpdateAsync(patientId, id, request, ct));

        app.MapGroup("/api/patients/{patientId:guid}/visits").RequirePermission(Permissions.ClinicalRead)
            .MapGet("/", (Guid patientId, FileService s, CancellationToken ct) => s.VisitsAsync(patientId, ct));
    }
}
