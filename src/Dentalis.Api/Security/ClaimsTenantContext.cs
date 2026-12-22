using System.Security.Claims;
using Dentalis.Application.Abstractions;
using Dentalis.Infrastructure.Identity;

namespace Dentalis.Api.Security;

public sealed class ClaimsTenantContext(IHttpContextAccessor accessor) : ITenantContext
{
    private ClaimsPrincipal? User => accessor.HttpContext?.User;

    public Guid? OrganizationId =>
        User?.Identity?.IsAuthenticated == true && Guid.TryParse(User.FindFirstValue(TenantClaimsPrincipalFactory.OrganizationClaim), out var id) ? id : null;

    public Guid? UserId =>
        User?.Identity?.IsAuthenticated == true && Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : null;

    public string? IpAddress => accessor.HttpContext?.Connection.RemoteIpAddress?.ToString();
}
