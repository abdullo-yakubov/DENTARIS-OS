using System.Text.Json.Serialization;

namespace Tabassum.Contracts;

public sealed record ProfileStatDto(string Key, int Value);

/// <summary><see cref="Permissions"/> is present only on the caller's own profile.</summary>
public sealed record ProfileDto(
    Guid Id, string Email, string FullName, IReadOnlyList<string> Roles,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<string>? Permissions,
    string? JobTitle, string? Specialization, string? Phone, string? Bio, string? Color, string? Language, DateOnly? WorkingSince,
    bool MfaEnabled, DateTimeOffset CreatedAt, IReadOnlyList<ProfileStatDto> Stats);

/// <summary>Deliberately has no email, roles or permissions: they cannot be changed through the profile.</summary>
public sealed record UpdateProfileRequest(
    string FullName, string? JobTitle, string? Specialization, string? Phone, string? Bio, string? Color, string? Language, DateOnly? WorkingSince);
