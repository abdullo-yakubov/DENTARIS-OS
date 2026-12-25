using Tabassum.Api.Security;
using Tabassum.Application.Security;
using Tabassum.Contracts;
using Tabassum.Domain.Security;

namespace Tabassum.Api.Endpoints;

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
