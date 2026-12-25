using Microsoft.AspNetCore.Identity;

namespace Dentalis.Infrastructure.Identity;

public sealed class AppUser : IdentityUser<Guid>
{
    public Guid OrganizationId { get; set; }
    public Guid? ClinicId { get; set; }
    public string FullName { get; set; } = string.Empty;
    public bool IsActive { get; set; } = true;
    public DateTimeOffset CreatedAt { get; set; }

    // Self-service profile; edited only by the user.
    public string? JobTitle { get; set; }
    public string? Specialization { get; set; }
    public string? Phone { get; set; }
    public string? Bio { get; set; }
    /// <summary>Key of a UI palette colour, never a raw CSS value.</summary>
    public string? Color { get; set; }
    public string? Language { get; set; }
    public DateOnly? WorkingSince { get; set; }
}

public sealed class AppRole : IdentityRole<Guid>
{
    public AppRole() { }
    public AppRole(string name) : base(name) { }
}
