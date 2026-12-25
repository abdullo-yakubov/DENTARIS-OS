using System.Text.RegularExpressions;
using Tabassum.Domain.Common;

namespace Tabassum.Domain.Scheduling;

/// <summary>Public booking page of one organization. Off by default; the slug is the only public identifier.</summary>
public sealed partial class OnlineBookingSettings : Entity, ITenantOwned
{
    public Guid OrganizationId { get; set; }
    /// <summary>Globally unique, lower-case, used in the public link.</summary>
    public string Slug { get; private set; } = string.Empty;
    public bool Enabled { get; private set; }
    public int DurationMinutes { get; private set; } = 30;
    /// <summary>How many days ahead patients may choose.</summary>
    public int HorizonDays { get; private set; } = 14;
    /// <summary>Minimum notice before a visit.</summary>
    public int LeadHours { get; private set; } = 12;
    public string? Message { get; private set; }
    public const int DefaultHoldMinutes = 120;
    /// <summary>How long a pending request keeps its time off the public page; 0 turns holding off.</summary>
    public int HoldMinutes { get; private set; } = DefaultHoldMinutes;

    public static OnlineBookingSettings Create(string slug) { var s = new OnlineBookingSettings(); s.SetSlug(slug); return s; }

    public void Update(string slug, bool enabled, int durationMinutes, int horizonDays, int leadHours, string? message, int holdMinutes = DefaultHoldMinutes)
    {
        if (durationMinutes is < 10 or > 240) throw new ArgumentException("Between 10 and 240 minutes.", nameof(durationMinutes));
        if (horizonDays is < 1 or > 60) throw new ArgumentException("Between 1 and 60 days.", nameof(horizonDays));
        if (leadHours is < 0 or > 168) throw new ArgumentException("Between 0 and 168 hours.", nameof(leadHours));
        if (holdMinutes is < 0 or > 1440) throw new ArgumentException("Between 0 and 1440 minutes.", nameof(holdMinutes));
        if (message is { Length: > 500 }) throw new ArgumentException("Message is too long (max 500).", nameof(message));
        SetSlug(slug);
        Enabled = enabled; DurationMinutes = durationMinutes; HorizonDays = horizonDays; LeadHours = leadHours; HoldMinutes = holdMinutes;
        Message = string.IsNullOrWhiteSpace(message) ? null : message.Trim();
    }

    private void SetSlug(string slug)
    {
        if (slug is null || slug.Length is < 3 or > 60 || !SlugFormat().IsMatch(slug))
            throw new ArgumentException("3-60 characters: lower-case latin letters, digits and single hyphens.", nameof(slug));
        Slug = slug;
    }

    [GeneratedRegex(@"\A[a-z0-9]+(-[a-z0-9]+)*\z")]
    private static partial Regex SlugFormat();
}

public enum BookingRequestStatus { New = 0, Confirmed = 1, Declined = 2 }

/// <summary>
/// A request from the public page. It never blocks the staff calendar (only holds the time on the public page for a while) and never creates a patient by itself: staff confirm it.
/// Never deleted: it ends as Confirmed (with patient and appointment) or Declined (with a reason).
/// </summary>
public sealed class BookingRequest : Entity, ITenantOwned
{
    public Guid OrganizationId { get; set; }
    public Guid DentistId { get; private set; }
    public DateTimeOffset StartsAt { get; private set; }
    public int DurationMinutes { get; private set; }
    public string LastName { get; private set; } = string.Empty;
    public string FirstName { get; private set; } = string.Empty;
    public string Phone { get; private set; } = string.Empty;
    /// <summary>PatientSearch.NormalizePhone(Phone); used for limits and matching.</summary>
    public string PhoneDigits { get; private set; } = string.Empty;
    public string? Comment { get; private set; }
    /// <summary>When the person agreed to the processing of the submitted contact data.</summary>
    public DateTimeOffset ConsentAt { get; private set; }
    /// <summary>Short code shown to the person, e.g. for a phone call. Not a secret and grants no access.</summary>
    public string Reference { get; private set; } = string.Empty;
    public BookingRequestStatus Status { get; private set; } = BookingRequestStatus.New;
    public Guid? PatientId { get; private set; }
    public Guid? AppointmentId { get; private set; }
    public string? DeclineReason { get; private set; }
    public Guid? HandledById { get; private set; }
    public DateTimeOffset? HandledAt { get; private set; }

    public static BookingRequest Create(Guid dentistId, DateTimeOffset startsAt, int durationMinutes, string lastName, string firstName,
        string phone, string phoneDigits, string? comment, string reference, DateTimeOffset consentAt)
    {
        static string Name(string v, string field) =>
            string.IsNullOrWhiteSpace(v) || v.Trim().Length > 100 ? throw new ArgumentException("Required (max 100).", field) : v.Trim();
        if (string.IsNullOrWhiteSpace(phone) || phone.Trim().Length > 40 || phoneDigits.Length is < 7 or > 20)
            throw new ArgumentException("A valid phone number is required.", nameof(phone));
        if (comment is { Length: > 300 }) throw new ArgumentException("Comment is too long (max 300).", nameof(comment));
        return new BookingRequest
        {
            DentistId = dentistId, StartsAt = startsAt.ToUniversalTime(), DurationMinutes = durationMinutes,
            LastName = Name(lastName, nameof(lastName)), FirstName = Name(firstName, nameof(firstName)),
            Phone = phone.Trim(), PhoneDigits = phoneDigits, Comment = string.IsNullOrWhiteSpace(comment) ? null : comment.Trim(),
            Reference = reference, ConsentAt = consentAt,
        };
    }

    public void Confirm(Guid patientId, Guid appointmentId, Guid by, DateTimeOffset at)
    {
        EnsureNew();
        Status = BookingRequestStatus.Confirmed; PatientId = patientId; AppointmentId = appointmentId; HandledById = by; HandledAt = at;
    }

    public void Decline(string reason, Guid by, DateTimeOffset at)
    {
        EnsureNew();
        if (string.IsNullOrWhiteSpace(reason) || reason.Trim().Length > 500) throw new ArgumentException("A reason is required (max 500).", nameof(reason));
        Status = BookingRequestStatus.Declined; DeclineReason = reason.Trim(); HandledById = by; HandledAt = at;
    }

    private void EnsureNew()
    {
        if (Status != BookingRequestStatus.New) throw new InvalidOperationException("The request has already been handled.");
    }
}
