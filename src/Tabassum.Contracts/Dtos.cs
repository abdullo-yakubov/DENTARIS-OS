namespace Tabassum.Contracts;

public sealed record SetupStatusDto(bool Initialized, bool CanRegisterOrganization);

public sealed record RegisterOrganizationRequest(
    string OrganizationName, string ClinicName, string AdminFullName, string AdminEmail, string AdminPassword,
    string? CountryCode = null, string? TimeZoneId = null, string? CurrencyCode = null, string? DefaultLocale = null);

public sealed record LoginRequest(string Email, string Password);

public sealed record CurrentUserDto(
    Guid Id, string Email, string FullName, Guid OrganizationId, Guid? ClinicId,
    IReadOnlyList<string> Roles, IReadOnlyList<string> Permissions);

public sealed record ClinicSettingsDto(
    Guid OrganizationId, string OrganizationName, string CountryCode, string TimeZoneId, string CurrencyCode, string DefaultLocale,
    Guid ClinicId, string ClinicName, string? Address, string? Phone, string? Email,
    string WorkdayStart, string WorkdayEnd, int SlotMinutes);

public sealed record UpdateClinicSettingsRequest(
    string OrganizationName, string CurrencyCode, string DefaultLocale, string TimeZoneId,
    string ClinicName, string? Address, string? Phone, string? Email,
    string WorkdayStart, string WorkdayEnd, int SlotMinutes);

public sealed record UserDto(Guid Id, string Email, string FullName, IReadOnlyList<string> Roles, bool IsActive);

public sealed record CreateUserRequest(string FullName, string Email, string Password, string Role);

public sealed record SetUserActiveRequest(bool IsActive);

public sealed record PatientDto(
    Guid Id, long Number, string LastName, string FirstName, string? MiddleName, DateOnly? BirthDate,
    string Sex, string? Phone, string? Email, string? Address, string? Note, bool IsArchived, DateTimeOffset CreatedAt);

public sealed record PatientInput(
    string LastName, string FirstName, string? MiddleName, DateOnly? BirthDate,
    string? Sex, string? Phone, string? Email, string? Address, string? Note);

public sealed record DuplicateCandidateDto(Guid Id, long Number, string FullName, DateOnly? BirthDate, string? Phone);

public sealed record CreatePatientResult(PatientDto Patient, IReadOnlyList<DuplicateCandidateDto> PossibleDuplicates);

public sealed record PagedResult<T>(IReadOnlyList<T> Items, int Total, int Page, int PageSize);

public sealed record AppointmentDto(
    Guid Id, Guid PatientId, string PatientName, Guid DentistId, string DentistName,
    DateTimeOffset StartsAt, DateTimeOffset EndsAt, string Status, string? Reason, Guid? ChairId = null);

public sealed record CreateAppointmentRequest(Guid PatientId, Guid DentistId, DateTimeOffset StartsAt, int DurationMinutes, string? Reason, Guid? ChairId = null);

public sealed record CancelAppointmentRequest(string Reason);

public sealed record ChangeAppointmentStatusRequest(string Status);

public sealed record BranchInput(string Name, string? Address, string? Phone);
public sealed record NameInput(string Name);
public sealed record ChairDto(Guid Id, string Name, bool IsActive);
public sealed record RoomDto(Guid Id, string Name, bool IsActive, IReadOnlyList<ChairDto> Chairs);
public sealed record BranchDto(Guid Id, string Name, string? Address, string? Phone, bool IsPrimary, IReadOnlyList<RoomDto> Rooms);

public sealed record WaitlistInput(Guid PatientId, Guid? DentistId, DateOnly? PreferredFrom, DateOnly? PreferredTo, string? Note);
public sealed record WaitlistBookRequest(Guid DentistId, DateTimeOffset StartsAt, int DurationMinutes, Guid? ChairId = null);
public sealed record WaitlistDto(Guid Id, Guid PatientId, string PatientName, string? Phone, Guid? DentistId, string? DentistName,
    DateOnly? PreferredFrom, DateOnly? PreferredTo, string? Note, string Status, Guid? AppointmentId, DateTimeOffset CreatedAt);
public sealed record ReminderDto(Guid AppointmentId, Guid PatientId, string PatientName, string? Phone, string DentistName, DateTimeOffset StartsAt, string Status);
