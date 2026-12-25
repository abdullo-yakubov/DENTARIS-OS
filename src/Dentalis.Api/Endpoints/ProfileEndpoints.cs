using Dentalis.Api.Security;
using Dentalis.Application.Services;
using Dentalis.Contracts;
using Dentalis.Domain.Security;

namespace Dentalis.Api.Endpoints;

public static class ProfileEndpoints
{
    public static void MapProfileEndpoints(this IEndpointRouteBuilder app)
    {
        var profile = app.MapGroup("/api/profile");
        profile.MapGet("", (ProfileService s, CancellationToken ct) => s.GetOwnAsync(ct)).RequireAuthorization();
        profile.MapPut("", (UpdateProfileRequest r, ProfileService s, CancellationToken ct) => s.UpdateOwnAsync(r, ct)).RequireAuthorization();
        profile.MapGet("/{userId:guid}", (Guid userId, ProfileService s, CancellationToken ct) => s.GetAsync(userId, ct))
            .RequirePermission(Permissions.UsersManage);
    }
}
