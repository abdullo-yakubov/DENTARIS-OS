using Dentalis.Domain.Common;

namespace Dentalis.Domain.Scheduling;

public enum WaitlistStatus { Waiting = 0, Booked = 1, Removed = 2 }

/// <summary>A patient waiting for a slot. Never deleted: it ends as Booked (with the appointment) or Removed (with a reason).</summary>
public sealed class WaitlistEntry : Entity, ITenantOwned
{
    public Guid OrganizationId { get; set; }
    public Guid PatientId { get; private set; }
    public Guid? DentistId { get; private set; }
    public DateOnly? PreferredFrom { get; private set; }
    public DateOnly? PreferredTo { get; private set; }
    public string? Note { get; private set; }
    public WaitlistStatus Status { get; private set; } = WaitlistStatus.Waiting;
    public Guid? AppointmentId { get; private set; }
    public string? RemovalReason { get; private set; }

    public static WaitlistEntry Create(Guid patientId, Guid? dentistId, DateOnly? from, DateOnly? to, string? note)
    {
        if (from is { } f && to is { } t && t < f) throw new ArgumentException("Preferred range is invalid.");
        if (note is { Length: > 500 }) throw new ArgumentException("Note is too long (max 500).", nameof(note));
        return new WaitlistEntry { PatientId = patientId, DentistId = dentistId, PreferredFrom = from, PreferredTo = to, Note = string.IsNullOrWhiteSpace(note) ? null : note.Trim() };
    }

    public void MarkBooked(Guid appointmentId)
    {
        if (Status != WaitlistStatus.Waiting) throw new InvalidOperationException("Entry is no longer waiting.");
        Status = WaitlistStatus.Booked; AppointmentId = appointmentId;
    }

    public void Remove(string reason)
    {
        if (Status != WaitlistStatus.Waiting) throw new InvalidOperationException("Entry is no longer waiting.");
        if (string.IsNullOrWhiteSpace(reason)) throw new ArgumentException("Reason is required.", nameof(reason));
        Status = WaitlistStatus.Removed; RemovalReason = reason.Trim();
    }
}
