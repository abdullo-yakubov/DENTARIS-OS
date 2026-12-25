using Tabassum.Api.Security;
using Tabassum.Application.Abstractions;
using Tabassum.Application.Ai;
using Tabassum.Application.Clinical;
using Tabassum.Application.Documents;
using Tabassum.Application.Finance;
using Tabassum.Application.Inventory;
using Tabassum.Application.Organizations;
using Tabassum.Application.Patients;
using Tabassum.Application.Reports;
using Tabassum.Application.Scheduling;
using Tabassum.Application.Security;
using Tabassum.Contracts;
using Tabassum.Domain.Security;
using Microsoft.EntityFrameworkCore;

namespace Tabassum.Api.Endpoints;

public static class BusinessEndpoints
{
    public static void MapBusinessEndpoints(this IEndpointRouteBuilder app)
    {
        var ai = app.MapGroup("/api/ai").RequirePermission(Permissions.AiUse);
        ai.MapGet("/status", (AiService s) => s.Status());
        ai.MapPost("/assist", (AiAssistRequest r, AiService s, CancellationToken ct) => s.AssistAsync(r, ct));

        var clinic = app.MapGroup("/api/clinic");
        clinic.MapGet("/", (ClinicService s, CancellationToken ct) => s.GetAsync(ct)).RequireAuthorization();
        clinic.MapGet("/branches", (FacilityService s, CancellationToken ct) => s.ListAsync(ct)).RequireAuthorization();
        clinic.MapPost("/branches", (BranchInput r, FacilityService s, CancellationToken ct) => s.AddBranchAsync(r, ct)).RequirePermission(Permissions.ClinicManage);
        clinic.MapPost("/branches/{id:guid}/rooms", (Guid id, NameInput r, FacilityService s, CancellationToken ct) => s.AddRoomAsync(id, r, ct)).RequirePermission(Permissions.ClinicManage);
        clinic.MapPost("/rooms/{id:guid}/chairs", (Guid id, NameInput r, FacilityService s, CancellationToken ct) => s.AddChairAsync(id, r, ct)).RequirePermission(Permissions.ClinicManage);
        clinic.MapPost("/rooms/{id:guid}/archive", (Guid id, FacilityService s, CancellationToken ct) => s.ArchiveRoomAsync(id, ct)).RequirePermission(Permissions.ClinicManage);
        clinic.MapPost("/chairs/{id:guid}/archive", (Guid id, FacilityService s, CancellationToken ct) => s.ArchiveChairAsync(id, ct)).RequirePermission(Permissions.ClinicManage);
        clinic.MapPut("/", (UpdateClinicSettingsRequest r, ClinicService s, CancellationToken ct) => s.UpdateAsync(r, ct)).RequirePermission(Permissions.ClinicManage);

        var users = app.MapGroup("/api/users").RequirePermission(Permissions.UsersManage);
        users.MapGet("/", (UserService s, CancellationToken ct) => s.ListAsync(ct));
        users.MapPost("/", async (CreateUserRequest r, UserService s, CancellationToken ct) => Results.Created("/api/users", await s.CreateAsync(r, ct)));
        users.MapPut("/{id:guid}/active", async (Guid id, SetUserActiveRequest r, UserService s, CancellationToken ct) =>
        { await s.SetActiveAsync(id, r.IsActive, ct); return Results.NoContent(); });

        var patients = app.MapGroup("/api/patients");
        patients.MapGet("/", (string? q, bool? archived, int? page, int? pageSize, PatientService s, CancellationToken ct) =>
            s.SearchAsync(q, archived ?? false, page ?? 1, pageSize ?? 25, ct)).RequirePermission(Permissions.PatientsRead);
        patients.MapGet("/{id:guid}", (Guid id, PatientService s, CancellationToken ct) => s.GetAsync(id, ct)).RequirePermission(Permissions.PatientsRead);
        patients.MapPost("/", async (PatientInput i, PatientService s, CancellationToken ct) =>
        {
            var r = await s.CreateAsync(i, ct);
            return Results.Created($"/api/patients/{r.Patient.Id}", r);
        }).RequirePermission(Permissions.PatientsWrite);
        patients.MapPut("/{id:guid}", (Guid id, PatientInput i, PatientService s, CancellationToken ct) => s.UpdateAsync(id, i, ct)).RequirePermission(Permissions.PatientsWrite);
        patients.MapPost("/{id:guid}/archive", async (Guid id, PatientService s, CancellationToken ct) => { await s.SetArchivedAsync(id, true, ct); return Results.NoContent(); }).RequirePermission(Permissions.PatientsWrite);
        patients.MapPost("/{id:guid}/restore", async (Guid id, PatientService s, CancellationToken ct) => { await s.SetArchivedAsync(id, false, ct); return Results.NoContent(); }).RequirePermission(Permissions.PatientsWrite);

        var records = app.MapGroup("/api/patients/{patientId:guid}/records");
        records.MapGet("/", (Guid patientId, ClinicalService s, CancellationToken ct) => s.ListRecordsAsync(patientId, ct)).RequirePermission(Permissions.ClinicalRead);
        records.MapGet("/{id:guid}", (Guid patientId, Guid id, ClinicalService s, CancellationToken ct) => s.GetRecordAsync(patientId, id, ct)).RequirePermission(Permissions.ClinicalRead);
        records.MapPost("/", async (Guid patientId, MedicalRecordInput i, ClinicalService s, CancellationToken ct) =>
        {
            var r = await s.CreateRecordAsync(patientId, i, ct);
            return Results.Created($"/api/patients/{patientId}/records/{r.Id}", r);
        }).RequirePermission(Permissions.ClinicalWrite);
        records.MapPut("/{id:guid}", (Guid patientId, Guid id, EditDraftRequest r, ClinicalService s, CancellationToken ct) => s.EditDraftAsync(patientId, id, r, ct)).RequirePermission(Permissions.ClinicalWrite);
        records.MapPost("/{id:guid}/approve", (Guid patientId, Guid id, ClinicalService s, CancellationToken ct) => s.ApproveAsync(patientId, id, ct)).RequirePermission(Permissions.ClinicalWrite);
        records.MapPost("/{id:guid}/amend", (Guid patientId, Guid id, AmendRecordRequest r, ClinicalService s, CancellationToken ct) => s.AmendAsync(patientId, id, r, ct)).RequirePermission(Permissions.ClinicalWrite);
        records.MapPost("/{id:guid}/archive", async (Guid patientId, Guid id, ArchiveRecordRequest r, ClinicalService s, CancellationToken ct) =>
        { await s.ArchiveAsync(patientId, id, r.Reason, ct); return Results.NoContent(); }).RequirePermission(Permissions.ClinicalWrite);

        var health = app.MapGroup("/api/patients/{patientId:guid}/health");
        health.MapGet("/", (Guid patientId, bool? includeResolved, ClinicalService s, CancellationToken ct) => s.ListHealthAsync(patientId, includeResolved ?? false, ct)).RequirePermission(Permissions.ClinicalRead);
        health.MapPost("/", async (Guid patientId, HealthItemInput i, ClinicalService s, CancellationToken ct) =>
            Results.Created($"/api/patients/{patientId}/health", await s.AddHealthAsync(patientId, i, ct))).RequirePermission(Permissions.ClinicalWrite);
        health.MapPost("/{itemId:guid}/resolve", (Guid patientId, Guid itemId, ResolveToothEntryRequest r, ClinicalService s, CancellationToken ct) => s.ResolveHealthAsync(patientId, itemId, r.Reason, ct)).RequirePermission(Permissions.ClinicalWrite);

        var chart = app.MapGroup("/api/patients/{patientId:guid}/chart");
        chart.MapGet("/", (Guid patientId, bool? includeResolved, ClinicalService s, CancellationToken ct) => s.GetChartAsync(patientId, includeResolved ?? false, ct)).RequirePermission(Permissions.ClinicalRead);
        chart.MapPost("/", async (Guid patientId, ToothEntryInput i, ClinicalService s, CancellationToken ct) =>
            Results.Created($"/api/patients/{patientId}/chart", await s.AddEntryAsync(patientId, i, ct))).RequirePermission(Permissions.ClinicalWrite);
        chart.MapPost("/{entryId:guid}/resolve", (Guid patientId, Guid entryId, ResolveToothEntryRequest r, ClinicalService s, CancellationToken ct) => s.ResolveEntryAsync(patientId, entryId, r.Reason, ct)).RequirePermission(Permissions.ClinicalWrite);

        var files = app.MapGroup("/api/patients/{patientId:guid}/files");
        files.MapGet("/", (Guid patientId, bool? includeArchived, FileService s, CancellationToken ct) => s.ListAsync(patientId, includeArchived ?? false, ct)).RequirePermission(Permissions.ClinicalRead);
        files.MapPost("/", async (Guid patientId, HttpContext http, FileService s, CancellationToken ct) =>
        {
            if (http.Features.Get<Microsoft.AspNetCore.Http.Features.IHttpMaxRequestBodySizeFeature>() is { IsReadOnly: false } lim) lim.MaxRequestBodySize = FileService.MaxBytes + 1;
            var name = Uri.UnescapeDataString(http.Request.Headers["X-File-Name"].ToString());
            return Results.Created($"/api/patients/{patientId}/files", await s.UploadAsync(patientId, name, http.Request.Body, ct));
        }).RequirePermission(Permissions.ClinicalWrite);
        files.MapGet("/{id:guid}/content", async (Guid patientId, Guid id, bool? preview, HttpContext http, FileService s, CancellationToken ct) =>
        {
            var (meta, data) = await s.DownloadAsync(patientId, id, preview ?? false, ct);
            http.Response.Headers.CacheControl = "no-store";
            return Results.File(data, meta.ContentType, meta.FileName);
        }).RequirePermission(Permissions.ClinicalRead);
        files.MapPost("/{id:guid}/archive", async (Guid patientId, Guid id, ArchiveFileRequest r, FileService s, CancellationToken ct) =>
        { await s.ArchiveAsync(patientId, id, r.Reason, ct); return Results.NoContent(); }).RequirePermission(Permissions.ClinicalWrite);

        var plans = app.MapGroup("/api/patients/{patientId:guid}/plans");
        plans.MapGet("/", (Guid patientId, TreatmentPlanService s, CancellationToken ct) => s.ListAsync(patientId, ct)).RequirePermission(Permissions.ClinicalRead);
        plans.MapPost("/", async (Guid patientId, TreatmentPlanInput i, TreatmentPlanService s, CancellationToken ct) => Results.Created($"/api/patients/{patientId}/plans", await s.CreateAsync(patientId, i, ct))).RequirePermission(Permissions.ClinicalWrite);
        plans.MapPost("/{id:guid}/items", (Guid patientId, Guid id, TreatmentPlanItemInput i, TreatmentPlanService s, CancellationToken ct) => s.AddItemAsync(patientId, id, i, ct)).RequirePermission(Permissions.ClinicalWrite);
        plans.MapDelete("/{id:guid}/items/{itemId:guid}", (Guid patientId, Guid id, Guid itemId, TreatmentPlanService s, CancellationToken ct) => s.RemoveItemAsync(patientId, id, itemId, ct)).RequirePermission(Permissions.ClinicalWrite);
        plans.MapPost("/{id:guid}/items/{itemId:guid}/complete", (Guid patientId, Guid id, Guid itemId, TreatmentPlanService s, CancellationToken ct) => s.CompleteItemAsync(patientId, id, itemId, ct)).RequirePermission(Permissions.ClinicalWrite);
        plans.MapPost("/{id:guid}/propose", (Guid patientId, Guid id, TreatmentPlanService s, CancellationToken ct) => s.ProposeAsync(patientId, id, ct)).RequirePermission(Permissions.ClinicalWrite);
        plans.MapPost("/{id:guid}/reopen", (Guid patientId, Guid id, TreatmentPlanService s, CancellationToken ct) => s.ReopenAsync(patientId, id, ct)).RequirePermission(Permissions.ClinicalWrite);
        plans.MapPost("/{id:guid}/accept", (Guid patientId, Guid id, AcceptPlanRequest r, TreatmentPlanService s, CancellationToken ct) => s.AcceptAsync(patientId, id, r, ct)).RequirePermission(Permissions.ClinicalWrite);
        plans.MapPost("/{id:guid}/decline", (Guid patientId, Guid id, DeclinePlanRequest r, TreatmentPlanService s, CancellationToken ct) => s.DeclineAsync(patientId, id, r, ct)).RequirePermission(Permissions.ClinicalWrite);

        var stock = app.MapGroup("/api/inventory");
        stock.MapGet("/items", (InventoryService s, CancellationToken ct) => s.ListAsync(ct)).RequirePermission(Permissions.InventoryRead);
        stock.MapPost("/items", async (StockItemInput i, InventoryService s, CancellationToken ct) =>
            Results.Created("/api/inventory/items", await s.CreateAsync(i, ct))).RequirePermission(Permissions.InventoryWrite);
        stock.MapGet("/items/{id:guid}/batches", (Guid id, InventoryService s, CancellationToken ct) => s.BatchesAsync(id, ct)).RequirePermission(Permissions.InventoryRead);
        stock.MapGet("/items/{id:guid}/movements", (Guid id, InventoryService s, CancellationToken ct) => s.MovementsAsync(id, ct)).RequirePermission(Permissions.InventoryRead);
        stock.MapPost("/items/{id:guid}/receive", async (Guid id, ReceiveStockRequest r, InventoryService s, CancellationToken ct) =>
            Results.Created($"/api/inventory/items/{id}/batches", await s.ReceiveAsync(id, r, ct))).RequirePermission(Permissions.InventoryWrite);
        stock.MapPost("/items/{id:guid}/issue", (Guid id, IssueStockRequest r, InventoryService s, CancellationToken ct) => s.IssueAsync(id, r, ct)).RequirePermission(Permissions.InventoryWrite);
        stock.MapPost("/items/{id:guid}/batches/{batchId:guid}/write-off", (Guid id, Guid batchId, WriteOffRequest r, InventoryService s, CancellationToken ct) => s.WriteOffAsync(id, batchId, r, ct)).RequirePermission(Permissions.InventoryWrite);

        var inv = app.MapGroup("/api/invoices");
        inv.MapGet("/", (Guid? patientId, FinanceService s, CancellationToken ct) => s.ListAsync(patientId, ct)).RequirePermission(Permissions.FinanceRead);
        inv.MapGet("/{id:guid}", (Guid id, FinanceService s, CancellationToken ct) => s.GetAsync(id, ct)).RequirePermission(Permissions.FinanceRead);
        inv.MapPost("/", async (CreateInvoiceRequest r, FinanceService s, CancellationToken ct) =>
        {
            var i = await s.CreateAsync(r, ct);
            return Results.Created($"/api/invoices/{i.Id}", i);
        }).RequirePermission(Permissions.FinanceWrite);
        inv.MapPost("/{id:guid}/issue", (Guid id, FinanceService s, CancellationToken ct) => s.IssueAsync(id, ct)).RequirePermission(Permissions.FinanceWrite);
        inv.MapPost("/{id:guid}/void", (Guid id, VoidInvoiceRequest r, FinanceService s, CancellationToken ct) => s.VoidAsync(id, r.Reason, ct)).RequirePermission(Permissions.FinanceWrite);
        inv.MapPost("/{id:guid}/payments", (Guid id, RecordPaymentRequest r, FinanceService s, CancellationToken ct) => s.RecordPaymentAsync(id, r, ct)).RequirePermission(Permissions.FinanceWrite);
        inv.MapPost("/{id:guid}/payments/{paymentId:guid}/reverse", (Guid id, Guid paymentId, ReversePaymentRequest r, FinanceService s, CancellationToken ct) => s.ReverseAsync(id, paymentId, r, ct)).RequirePermission(Permissions.FinanceWrite);

        var cash = app.MapGroup("/api/cash");
        cash.MapGet("/shifts", (CashService s, CancellationToken ct) => s.ListAsync(ct)).RequirePermission(Permissions.FinanceRead);
        cash.MapGet("/current", async (CashService s, CancellationToken ct) => await s.CurrentAsync(ct) is { } cur ? Results.Ok(cur) : Results.NoContent()).RequirePermission(Permissions.FinanceRead);
        cash.MapPost("/open", (OpenShiftRequest r, CashService s, CancellationToken ct) => s.OpenAsync(r, ct)).RequirePermission(Permissions.FinanceWrite);
        cash.MapPost("/close", (CloseShiftRequest r, CashService s, CancellationToken ct) => s.CloseAsync(r, ct)).RequirePermission(Permissions.FinanceWrite);
        cash.MapGet("/expenses", (DateTimeOffset? from, DateTimeOffset? to, CashService s, CancellationToken ct) => s.ExpensesAsync(from, to, ct)).RequirePermission(Permissions.FinanceRead);
        cash.MapPost("/expenses", async (ExpenseInput r, CashService s, CancellationToken ct) => Results.Created("/api/cash/expenses", await s.AddExpenseAsync(r, ct))).RequirePermission(Permissions.FinanceWrite);
        cash.MapPost("/expenses/{id:guid}/void", (Guid id, VoidInvoiceRequest r, CashService s, CancellationToken ct) => s.VoidExpenseAsync(id, r.Reason, ct)).RequirePermission(Permissions.FinanceWrite);
        cash.MapGet("/shifts/{id:guid}/export.xlsx", async (Guid id, CashService s, CancellationToken ct) => Results.File(await s.ZReportXlsxAsync(id, ct), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", $"z-report-{id:N}.xlsx")).RequirePermission(Permissions.FinanceRead);

        var ops = app.MapGroup("/api/operations");
        ops.MapGet("/equipment", (OperationsService s, CancellationToken ct) => s.EquipmentAsync(ct)).RequirePermission(Permissions.InventoryRead);
        ops.MapPost("/equipment", async (EquipmentInput r, OperationsService s, CancellationToken ct) => Results.Created("/api/operations/equipment", await s.AddEquipmentAsync(r, ct))).RequirePermission(Permissions.InventoryWrite);
        ops.MapPost("/equipment/{id:guid}/service", (Guid id, ServiceRequest r, OperationsService s, CancellationToken ct) => s.ServiceAsync(id, r, ct)).RequirePermission(Permissions.InventoryWrite);
        ops.MapPost("/equipment/{id:guid}/archive", async (Guid id, OperationsService s, CancellationToken ct) => { await s.ArchiveEquipmentAsync(id, ct); return Results.NoContent(); }).RequirePermission(Permissions.InventoryWrite);
        ops.MapGet("/sterilization", (OperationsService s, CancellationToken ct) => s.CyclesAsync(ct)).RequirePermission(Permissions.InventoryRead);
        ops.MapPost("/sterilization", async (SterilizationInput r, OperationsService s, CancellationToken ct) => Results.Created("/api/operations/sterilization", await s.AddCycleAsync(r, ct))).RequirePermission(Permissions.InventoryWrite);
        ops.MapGet("/lab-orders", (bool? openOnly, OperationsService s, CancellationToken ct) => s.LabOrdersAsync(openOnly ?? false, ct)).RequirePermission(Permissions.InventoryRead);
        ops.MapPost("/lab-orders", async (LabOrderInput r, OperationsService s, CancellationToken ct) => Results.Created("/api/operations/lab-orders", await s.AddLabOrderAsync(r, ct))).RequirePermission(Permissions.InventoryWrite);
        ops.MapPost("/lab-orders/{id:guid}/receive", (Guid id, ReceiveLabRequest r, OperationsService s, CancellationToken ct) => s.ReceiveAsync(id, r, ct)).RequirePermission(Permissions.InventoryWrite);
        ops.MapPost("/lab-orders/{id:guid}/cancel", (Guid id, VoidInvoiceRequest r, OperationsService s, CancellationToken ct) => s.CancelLabAsync(id, r.Reason, ct)).RequirePermission(Permissions.InventoryWrite);

        var wl = app.MapGroup("/api/waitlist");
        wl.MapGet("/", (string? status, WaitlistService s, CancellationToken ct) => s.ListAsync(status, ct)).RequirePermission(Permissions.AppointmentsRead);
        wl.MapPost("/", async (WaitlistInput r, WaitlistService s, CancellationToken ct) => Results.Created("/api/waitlist", await s.AddAsync(r, ct))).RequirePermission(Permissions.AppointmentsWrite);
        wl.MapPost("/{id:guid}/book", (Guid id, WaitlistBookRequest r, WaitlistService s, CancellationToken ct) => s.BookAsync(id, r, ct)).RequirePermission(Permissions.AppointmentsWrite);
        wl.MapPost("/{id:guid}/remove", async (Guid id, CancelAppointmentRequest r, WaitlistService s, CancellationToken ct) => { await s.RemoveAsync(id, r.Reason, ct); return Results.NoContent(); }).RequirePermission(Permissions.AppointmentsWrite);
        app.MapGet("/api/reminders", (int? hours, WaitlistService s, CancellationToken ct) => s.RemindersAsync(hours ?? 48, ct)).RequirePermission(Permissions.AppointmentsRead);

        var appts = app.MapGroup("/api/appointments");
        appts.MapGet("/", (DateTimeOffset from, DateTimeOffset to, Guid? dentistId, AppointmentService s, CancellationToken ct) =>
            s.ListAsync(from, to, dentistId, ct)).RequirePermission(Permissions.AppointmentsRead);
        appts.MapGet("/dentists", async (IUserDirectory dir, ITenantContext t, CancellationToken ct) =>
            (await dir.ListAsync(t.RequireOrganization(), ct))
                .Where(DentistRule.IsBookable)
                .Select(u => new { u.Id, u.FullName })).RequirePermission(Permissions.AppointmentsRead);
        appts.MapPost("/", async (CreateAppointmentRequest r, AppointmentService s, CancellationToken ct) =>
            Results.Created("/api/appointments", await s.CreateAsync(r, ct))).RequirePermission(Permissions.AppointmentsWrite);
        appts.MapPost("/{id:guid}/cancel", async (Guid id, CancelAppointmentRequest r, AppointmentService s, CancellationToken ct) =>
        { await s.CancelAsync(id, r.Reason, ct); return Results.NoContent(); }).RequirePermission(Permissions.AppointmentsWrite);
        appts.MapPost("/{id:guid}/status", async (Guid id, ChangeAppointmentStatusRequest r, AppointmentService s, CancellationToken ct) =>
        { await s.ChangeStatusAsync(id, r.Status, ct); return Results.NoContent(); }).RequirePermission(Permissions.AppointmentsWrite);

        app.MapGet("/api/analytics/overview", (int? months, AnalyticsService s, CancellationToken ct) => s.OverviewAsync(months ?? 6, ct))
            .RequirePermission(Permissions.FinanceRead);

        app.MapGet("/api/audit", async (IAppDbContext db, CancellationToken ct) =>
            await db.AuditEntries.AsNoTracking().OrderByDescending(a => a.OccurredAt).Take(100)
                .Select(a => new { a.Id, a.Action, a.EntityType, a.EntityId, a.UserId, a.OccurredAt, a.Reason }).ToListAsync(ct))
            .RequirePermission(Permissions.AuditRead);
    }
}
