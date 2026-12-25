using Dentalis.Api.Security;
using Dentalis.Application.Services;
using Dentalis.Contracts;
using Dentalis.Domain.Security;

namespace Dentalis.Api.Endpoints;

public static class PayrollEndpoints
{
    public static void MapPayrollEndpoints(this IEndpointRouteBuilder app)
    {
        var payroll = app.MapGroup("/api/payroll").RequirePermission(Permissions.PayrollRead);
        payroll.MapGet("/employees", (PayrollService s, CancellationToken ct) => s.EmployeesAsync(ct));
        payroll.MapGet("/runs", (PayrollService s, CancellationToken ct) => s.ListAsync(ct));
        payroll.MapGet("/runs/{id:guid}", (Guid id, PayrollService s, CancellationToken ct) => s.GetAsync(id, ct));

        payroll.MapGet("/attributions", (DateOnly from, DateOnly to, PayrollService s, CancellationToken ct) => s.AttributionsAsync(from, to, ct))
            .RequirePermission(Permissions.PayrollManage).RequirePermission(Permissions.FinanceRead);
        payroll.MapPut("/attributions", async (PayAttributionRequest r, PayrollService s, CancellationToken ct) =>
            { await s.AttributeAsync(r, ct); return Results.NoContent(); })
            .RequirePermission(Permissions.PayrollManage).RequirePermission(Permissions.FinanceRead);
        payroll.MapPost("/rules", (PayRuleRequest r, PayrollService s, CancellationToken ct) => s.AddRuleAsync(r, ct))
            .RequirePermission(Permissions.PayrollManage);
        payroll.MapPost("/runs", (PayrollRunRequest r, PayrollService s, CancellationToken ct) => s.CreateAsync(r, ct))
            .RequirePermission(Permissions.PayrollManage);
        payroll.MapPost("/runs/{id:guid}/recalculate", (Guid id, PayrollService s, CancellationToken ct) => s.RecalculateAsync(id, ct))
            .RequirePermission(Permissions.PayrollManage);
        payroll.MapPost("/runs/{id:guid}/adjustments", (Guid id, PayrollAdjustmentRequest r, PayrollService s, CancellationToken ct) => s.AddAdjustmentAsync(id, r, ct))
            .RequirePermission(Permissions.PayrollManage);
        payroll.MapDelete("/runs/{id:guid}/adjustments/{lineId:guid}", (Guid id, Guid lineId, PayrollService s, CancellationToken ct) => s.RemoveAdjustmentAsync(id, lineId, ct))
            .RequirePermission(Permissions.PayrollManage);
        payroll.MapPost("/runs/{id:guid}/post", (Guid id, PayrollService s, CancellationToken ct) => s.PostAsync(id, ct))
            .RequirePermission(Permissions.PayrollManage);
        payroll.MapPost("/runs/{id:guid}/reverse", (Guid id, PayrollReasonRequest r, PayrollService s, CancellationToken ct) => s.ReverseAsync(id, r, ct))
            .RequirePermission(Permissions.PayrollManage);
        payroll.MapPost("/runs/{id:guid}/discard", (Guid id, PayrollReasonRequest r, PayrollService s, CancellationToken ct) => s.DiscardAsync(id, r, ct))
            .RequirePermission(Permissions.PayrollManage);
    }
}
