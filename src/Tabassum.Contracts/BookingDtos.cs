namespace Tabassum.Contracts;

public sealed record BookingSettingsDto(string Slug, bool Enabled, int DurationMinutes, int HorizonDays, int LeadHours, string? Message, uint Version, int HoldMinutes);

public sealed record BookingSettingsInput(string? Slug, bool Enabled, int DurationMinutes, int HorizonDays, int LeadHours, string? Message, uint Version, int? HoldMinutes = null);

public sealed record BookingPatientMatchDto(Guid PatientId, long Number, string FullName);

/// <summary><paramref name="SlotFree"/> and <paramref name="Matches"/> are filled for new requests only.</summary>
public sealed record BookingRequestDto(
    Guid Id, string Reference, string Status, Guid DentistId, string DentistName, DateTimeOffset StartsAt, int DurationMinutes,
    string LastName, string FirstName, string Phone, string? Comment, DateTimeOffset CreatedAt,
    bool? SlotFree, IReadOnlyList<BookingPatientMatchDto> Matches,
    Guid? PatientId, Guid? AppointmentId, string? DeclineReason, string? HandledByName, DateTimeOffset? HandledAt,
    DateTimeOffset? HeldUntil = null, bool HeldByOther = false);

public sealed record BookingRequestPageDto(IReadOnlyList<BookingRequestDto> Items, bool HasMore);

/// <summary>Time softly held by a pending public request.</summary>
public sealed record BookingHoldDto(Guid RequestId, Guid DentistId, DateTimeOffset StartsAt, int DurationMinutes, DateTimeOffset HeldUntil);

public sealed record BookingRequestCountDto(int New);

public sealed record ConfirmBookingRequest(Guid? PatientId, DateTimeOffset? StartsAt, Guid? DentistId);

public sealed record DeclineBookingRequest(string? Reason);

public sealed record PublicDentistDto(Guid Id, string Name, string? Specialization);

public sealed record PublicBookingInfoDto(
    string ClinicName, string? Message, int DurationMinutes, string TimeZone, DateOnly FirstDate, DateOnly LastDate,
    IReadOnlyList<PublicDentistDto> Dentists);

public sealed record PublicSlotDto(Guid DentistId, DateTimeOffset StartsAt);

/// <param name="Website">Honeypot: people never see this field.</param>
public sealed record PublicBookingInput(
    Guid DentistId, DateTimeOffset StartsAt, string? LastName, string? FirstName, string? Phone, string? Comment, bool Consent, string? Website);

public sealed record PublicBookingReceiptDto(string Reference, DateTimeOffset StartsAt);
