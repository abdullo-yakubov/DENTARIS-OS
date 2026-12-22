using Dentalis.Domain.Common;

namespace Dentalis.Domain.Organizations;

public sealed class Organization : Entity
{
    public required string Name { get; set; }
    public string CountryCode { get; set; } = "TJ";
    public string TimeZoneId { get; set; } = "Asia/Dushanbe";
    public string CurrencyCode { get; set; } = "TJS";
    public string DefaultLocale { get; set; } = "ru";
}

/// <summary>A clinic (branch) of an organization.</summary>
public sealed class Clinic : Entity, ITenantOwned
{
    public Guid OrganizationId { get; set; }
    public required string Name { get; set; }
    public string? Address { get; set; }
    public string? Phone { get; set; }
    public string? Email { get; set; }
    /// <summary>Working day start, local clinic time.</summary>
    public TimeOnly WorkdayStart { get; set; } = new(9, 0);
    public TimeOnly WorkdayEnd { get; set; } = new(18, 0);
    public int SlotMinutes { get; set; } = 30;
    public bool IsPrimary { get; set; }
}
