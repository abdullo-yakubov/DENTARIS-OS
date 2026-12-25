using Dentalis.Api.Security;
using Dentalis.Application.Services;
using Dentalis.Domain.Security;

namespace Dentalis.Api.Endpoints;

public static class ForecastEndpoints
{
    public static void MapForecastEndpoints(this IEndpointRouteBuilder app) =>
        app.MapGet("/api/inventory/forecast", (StockForecastService s, CancellationToken ct) => s.ForecastAsync(ct))
            .RequirePermission(Permissions.InventoryRead);
}
