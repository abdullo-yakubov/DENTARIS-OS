using System.Security.Claims;
using Dentalis.Application.Abstractions;
using Dentalis.Infrastructure.Identity;

namespace Dentalis.Api.Security;

public sealed class ClaimsTenantContext(IHttpContextAccessor accessor) : ITenantContext, IPublicTenantScope
{
    private Guid? _public;

    private ClaimsPrincipal? User => accessor.HttpContext?.User;

    /// <summary>Public pages act without a user: even a signed-in visitor gets no identity or permissions of another tenant.</summary>
    public void Enter(Guid organizationId)
    {
        if (organizationId == Guid.Empty || (_public is { } current && current != organizationId))
            throw new InvalidOperationException("The public tenant scope can be set once per request.");
        _public = organizationId;
    }

    public Guid? OrganizationId => _public is { } scoped ? scoped :
        User?.Identity?.IsAuthenticated == true && Guid.TryParse(User.FindFirstValue(TenantClaimsPrincipalFactory.OrganizationClaim), out var id) ? id : null;

    public Guid? UserId => _public is null &&
        User?.Identity?.IsAuthenticated == true && Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : null;

    public string? IpAddress => accessor.HttpContext?.Connection.RemoteIpAddress?.ToString();
}
