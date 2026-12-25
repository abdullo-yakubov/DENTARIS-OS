using Tabassum.Api.Security;
using Tabassum.Application.Inventory;
using Tabassum.Domain.Security;

namespace Tabassum.Api.Endpoints;

public static class ForecastEndpoints
{
    public static void MapForecastEndpoints(this IEndpointRouteBuilder app) =>
        app.MapGet("/api/inventory/forecast", (StockForecastService s, CancellationToken ct) => s.ForecastAsync(ct))
            .RequirePermission(Permissions.InventoryRead);
}
