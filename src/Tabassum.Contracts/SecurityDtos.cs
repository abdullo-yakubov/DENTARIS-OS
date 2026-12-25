namespace Tabassum.Contracts;

public sealed record MfaPolicyDto(
    IReadOnlyList<string> RequiredRoles, int GracePeriodDays, IReadOnlyList<string> AvailableRoles,
    bool CallerHasMfa, int UsersWithoutMfa);

public sealed record MfaPolicyRequest(IReadOnlyList<string> RequiredRoles, int GracePeriodDays);

/// <summary>What the policy means for the signed-in person. <c>Enforced</c>: only enrolment is available.</summary>
public sealed record MfaRequirementDto(bool Required, bool Enrolled, bool Enforced, DateTimeOffset? Deadline);

public sealed record UserMfaDto(Guid UserId, bool Enabled);

/// <summary>Password is the acting person's own, typed again.</summary>
public sealed record MfaResetRequest(string Password, string Reason);
