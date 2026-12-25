using System.Globalization;
using Dentalis.Domain.Common;

namespace Dentalis.Domain.Security;

/// <summary>
/// Which roles of an organization must use a second factor. No row, or no required role, means the policy is off.
/// Every role remembers when it became required, so adding a role later still gives its people a full grace period.
/// </summary>
public sealed class MfaPolicy : Entity, ITenantOwned
{
    public const int MaxGracePeriodDays = 90;

    public Guid OrganizationId { get; set; }
    /// <summary>"Role=unixSeconds" pairs separated by ';'. Written only by <see cref="Apply"/>.</summary>
    public string Requirements { get; private set; } = string.Empty;
    public int GracePeriodDays { get; private set; }

    public IReadOnlyDictionary<string, DateTimeOffset> RequiredSince()
    {
        var result = new Dictionary<string, DateTimeOffset>(StringComparer.Ordinal);
        foreach (var pair in Requirements.Split(';', StringSplitOptions.RemoveEmptyEntries))
        {
            var at = pair.IndexOf('=');
            result[pair[..at]] = DateTimeOffset.FromUnixTimeSeconds(long.Parse(pair[(at + 1)..], CultureInfo.InvariantCulture));
        }
        return result;
    }

    /// <summary>Replaces the set of required roles. A role that stays required keeps its original date.</summary>
    public void Apply(IEnumerable<string> roles, int gracePeriodDays, DateTimeOffset now)
    {
        if (gracePeriodDays is < 0 or > MaxGracePeriodDays) throw new ArgumentOutOfRangeException(nameof(gracePeriodDays));
        var known = RequiredSince();
        var next = roles.Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal).Select(role =>
        {
            if (!RoleNames.All.Contains(role)) throw new ArgumentException("Unknown role.", nameof(roles));
            var since = known.TryGetValue(role, out var old) ? old : now;
            return $"{role}={since.ToUnixTimeSeconds().ToString(CultureInfo.InvariantCulture)}";
        });
        Requirements = string.Join(';', next);
        GracePeriodDays = gracePeriodDays;
    }

    /// <summary>
    /// The moment from which a person with these roles must have MFA; null when none of the roles requires it.
    /// The grace period starts when the role became required or when the account was created, whichever is later.
    /// </summary>
    public DateTimeOffset? DeadlineFor(IEnumerable<string> roles, DateTimeOffset accountCreatedAt)
    {
        var since = RequiredSince();
        DateTimeOffset? earliest = null;
        foreach (var role in roles)
        {
            if (!since.TryGetValue(role, out var from)) continue;
            var deadline = (from > accountCreatedAt ? from : accountCreatedAt).AddDays(GracePeriodDays);
            if (earliest is null || deadline < earliest) earliest = deadline;
        }
        return earliest;
    }
}
