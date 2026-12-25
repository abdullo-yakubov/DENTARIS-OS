using Dentalis.Api.Security;
using Dentalis.Application.Services;
using Dentalis.Contracts;
using Dentalis.Domain.Security;

namespace Dentalis.Api.Endpoints;

public static class SpecialtyEndpoints
{
    public static void MapSpecialtyEndpoints(this IEndpointRouteBuilder app)
    {
        var g = app.MapGroup("/api/patients/{patientId:guid}/specialty").RequirePermission(Permissions.ClinicalRead);

        g.MapGet("/perio", async (Guid patientId, SpecialtyService s, CancellationToken ct) =>
            Results.Ok(await s.ListPerioAsync(patientId, ct)));
        g.MapGet("/perio/{id:guid}", async (Guid patientId, Guid id, SpecialtyService s, CancellationToken ct) =>
            Results.Ok(await s.GetPerioAsync(patientId, id, ct)));
        g.MapPost("/perio", async (Guid patientId, PerioExamInput r, SpecialtyService s, CancellationToken ct) =>
            Results.Ok(await s.CreatePerioAsync(patientId, r, ct))).RequirePermission(Permissions.ClinicalWrite);
        g.MapPut("/perio/{id:guid}", async (Guid patientId, Guid id, UpdatePerioExamRequest r, SpecialtyService s, CancellationToken ct) =>
            Results.Ok(await s.UpdatePerioAsync(patientId, id, r, ct))).RequirePermission(Permissions.ClinicalWrite);
        g.MapPost("/perio/{id:guid}/finalize", async (Guid patientId, Guid id, SpecialtyVersionRequest r, SpecialtyService s, CancellationToken ct) =>
            Results.Ok(await s.FinalizePerioAsync(patientId, id, r.Version, ct))).RequirePermission(Permissions.ClinicalWrite);
        g.MapPost("/perio/{id:guid}/correction", async (Guid patientId, Guid id, SpecialtyCorrectionRequest r, SpecialtyService s, CancellationToken ct) =>
            Results.Ok(await s.CorrectPerioAsync(patientId, id, r.Reason, ct))).RequirePermission(Permissions.ClinicalWrite);

        g.MapGet("/endo", async (Guid patientId, SpecialtyService s, CancellationToken ct) =>
            Results.Ok(await s.ListEndoAsync(patientId, ct)));
        g.MapPost("/endo", async (Guid patientId, EndoInput r, SpecialtyService s, CancellationToken ct) =>
            Results.Ok(await s.CreateEndoAsync(patientId, r, ct))).RequirePermission(Permissions.ClinicalWrite);
        g.MapPut("/endo/{id:guid}", async (Guid patientId, Guid id, UpdateEndoRequest r, SpecialtyService s, CancellationToken ct) =>
            Results.Ok(await s.UpdateEndoAsync(patientId, id, r, ct))).RequirePermission(Permissions.ClinicalWrite);
        g.MapPost("/endo/{id:guid}/finalize", async (Guid patientId, Guid id, SpecialtyVersionRequest r, SpecialtyService s, CancellationToken ct) =>
            Results.Ok(await s.FinalizeEndoAsync(patientId, id, r.Version, ct))).RequirePermission(Permissions.ClinicalWrite);
        g.MapPost("/endo/{id:guid}/correction", async (Guid patientId, Guid id, SpecialtyCorrectionRequest r, SpecialtyService s, CancellationToken ct) =>
            Results.Ok(await s.CorrectEndoAsync(patientId, id, r.Reason, ct))).RequirePermission(Permissions.ClinicalWrite);

        g.MapGet("/implants", async (Guid patientId, SpecialtyService s, CancellationToken ct) =>
            Results.Ok(await s.ListImplantsAsync(patientId, ct)));
        g.MapPost("/implants", async (Guid patientId, CreateImplantRequest r, SpecialtyService s, CancellationToken ct) =>
            Results.Ok(await s.CreateImplantAsync(patientId, r, ct))).RequirePermission(Permissions.ClinicalWrite);
        g.MapPut("/implants/{id:guid}", async (Guid patientId, Guid id, UpdateImplantRequest r, SpecialtyService s, CancellationToken ct) =>
            Results.Ok(await s.UpdateImplantAsync(patientId, id, r, ct))).RequirePermission(Permissions.ClinicalWrite);
        g.MapPost("/implants/{id:guid}/finalize", async (Guid patientId, Guid id, SpecialtyVersionRequest r, SpecialtyService s, CancellationToken ct) =>
            Results.Ok(await s.FinalizeImplantAsync(patientId, id, r.Version, ct))).RequirePermission(Permissions.ClinicalWrite);
        g.MapPost("/implants/{id:guid}/correction", async (Guid patientId, Guid id, SpecialtyCorrectionRequest r, SpecialtyService s, CancellationToken ct) =>
            Results.Ok(await s.CorrectImplantAsync(patientId, id, r.Reason, ct))).RequirePermission(Permissions.ClinicalWrite);
        g.MapPost("/implants/{id:guid}/events", async (Guid patientId, Guid id, AddImplantEventRequest r, SpecialtyService s, CancellationToken ct) =>
            Results.Ok(await s.AddImplantEventAsync(patientId, id, r, ct))).RequirePermission(Permissions.ClinicalWrite);

        g.MapGet("/ortho", async (Guid patientId, SpecialtyService s, CancellationToken ct) =>
            Results.Ok(await s.ListOrthoAsync(patientId, ct)));
        g.MapPost("/ortho", async (Guid patientId, OrthoInput r, SpecialtyService s, CancellationToken ct) =>
            Results.Ok(await s.CreateOrthoAsync(patientId, r, ct))).RequirePermission(Permissions.ClinicalWrite);
        g.MapPut("/ortho/{id:guid}", async (Guid patientId, Guid id, UpdateOrthoRequest r, SpecialtyService s, CancellationToken ct) =>
            Results.Ok(await s.UpdateOrthoAsync(patientId, id, r, ct))).RequirePermission(Permissions.ClinicalWrite);
        g.MapPost("/ortho/{id:guid}/finalize", async (Guid patientId, Guid id, SpecialtyVersionRequest r, SpecialtyService s, CancellationToken ct) =>
            Results.Ok(await s.FinalizeOrthoAsync(patientId, id, r.Version, ct))).RequirePermission(Permissions.ClinicalWrite);
        g.MapPost("/ortho/{id:guid}/correction", async (Guid patientId, Guid id, SpecialtyCorrectionRequest r, SpecialtyService s, CancellationToken ct) =>
            Results.Ok(await s.CorrectOrthoAsync(patientId, id, r.Reason, ct))).RequirePermission(Permissions.ClinicalWrite);
        g.MapPost("/ortho/{id:guid}/visits", async (Guid patientId, Guid id, AddOrthoVisitRequest r, SpecialtyService s, CancellationToken ct) =>
            Results.Ok(await s.AddOrthoVisitAsync(patientId, id, r, ct))).RequirePermission(Permissions.ClinicalWrite);
    }
}
