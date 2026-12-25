using System.Security.Claims;
using Tabassum.Api.Security;
using Tabassum.Application.Reports;
using Tabassum.Contracts;
using Tabassum.Domain.Security;

namespace Tabassum.Api.Endpoints;

public static class ReportsEndpoints
{
    private const string XlsxContentType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

    public static void MapReportsEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/reports");

        // Any signed-in user may ask; the list contains only what their permissions allow.
        group.MapGet("", (ReportService s, ClaimsPrincipal user) => s.Catalog(PermissionsOf(user))).RequireAuthorization();

        // One route per report, so that each carries its own permission policy.
        foreach (var report in ReportCatalog.All)
        {
            var key = report.Key;
            group.MapGet($"/{key}", ([AsParameters] ReportParams p, ReportService s, ClaimsPrincipal user, CancellationToken ct) =>
                    s.BuildAsync(key, p, PermissionsOf(user), ct))
                .RequirePermission(report.Permission);
            group.MapGet($"/{key}/xlsx", async ([AsParameters] ReportParams p, ReportService s, ClaimsPrincipal user, CancellationToken ct) =>
                    Results.File(await s.ExportAsync(key, p, PermissionsOf(user), ct), XlsxContentType, $"report-{key}.xlsx"))
                .RequirePermission(report.Permission);
        }
    }

    private static IReadOnlySet<string> PermissionsOf(ClaimsPrincipal user) =>
        Permissions.ForRoles(user.FindAll(ClaimTypes.Role).Select(c => c.Value));
}
