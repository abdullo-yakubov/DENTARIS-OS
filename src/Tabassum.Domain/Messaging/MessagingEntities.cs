using Tabassum.Domain.Common;

namespace Tabassum.Domain.Messaging;

public enum MessageChannel { Sms, WhatsApp, Telegram, Phone, Email }
public enum MessageKind { Reminder, FollowUp, Debt, Birthday }
public enum MessageStatus { Prepared, Sent, Cancelled, Failed }
public enum ConsentSource { Verbal, Written, Online, Messenger, Other }

/// <summary>
/// One grant or withdrawal of consent for one channel. Append-only: the latest record decides, the older ones are the history.
/// Only the patient reference may be re-pointed, when duplicate patient cards are merged.
/// </summary>
public sealed class ConsentRecord : Entity, ITenantOwned
{
    public Guid OrganizationId { get; set; }
    public Guid PatientId { get; set; }
    public MessageChannel Channel { get; private set; }
    public bool Granted { get; private set; }
    public ConsentSource Source { get; private set; }
    public string? Note { get; private set; }
    public Guid? RecordedByUserId { get; private set; }
    public DateTimeOffset RecordedAt { get; private set; }

    public static ConsentRecord Create(Guid patientId, MessageChannel channel, bool granted, ConsentSource source, string? note, Guid? userId, DateTimeOffset at) => new()
    {
        PatientId = patientId,
        Channel = channel,
        Granted = granted,
        Source = source,
        Note = string.IsNullOrWhiteSpace(note) ? null : note.Trim(),
        RecordedByUserId = userId,
        RecordedAt = at.ToUniversalTime(),
    };
}

/// <summary>Clinic's own wording for a kind and language; without one the built-in text is used.</summary>
public sealed class MessageTemplate : Entity, ITenantOwned
{
    public Guid OrganizationId { get; set; }
    public MessageKind Kind { get; private set; }
    public string Language { get; private set; } = "ru";
    public string Body { get; set; } = string.Empty;

    public static MessageTemplate Create(MessageKind kind, string language, string body) => new() { Kind = kind, Language = language, Body = body };
}

/// <summary>Quiet hours of the organization, in clinic local time.</summary>
public sealed class MessagingSettings : Entity, ITenantOwned
{
    public static readonly TimeOnly DefaultQuietStart = new(21, 0);
    public static readonly TimeOnly DefaultQuietEnd = new(9, 0);

    public Guid OrganizationId { get; set; }
    public TimeOnly QuietStart { get; set; } = DefaultQuietStart;
    public TimeOnly QuietEnd { get; set; } = DefaultQuietEnd;
}

/// <summary>
/// A message a person still has to send by hand. Nothing is sent by the system. The text and address are fixed when prepared;
/// afterwards only the status changes, once.
/// </summary>
public sealed class OutboxMessage : Entity, ITenantOwned
{
    public Guid OrganizationId { get; set; }
    public Guid PatientId { get; set; }
    public MessageChannel Channel { get; private set; }
    public MessageKind Kind { get; private set; }
    public string Language { get; private set; } = "ru";
    public string Address { get; private set; } = string.Empty;
    public string Body { get; private set; } = string.Empty;
    public MessageStatus Status { get; private set; }
    public string IdempotencyKey { get; private set; } = string.Empty;
    public DateTimeOffset NotBefore { get; private set; }
    public Guid? AppointmentId { get; private set; }
    /// <summary>Visit time the text mentions; a moved visit makes the message stale.</summary>
    public DateTimeOffset? VisitStartsAt { get; private set; }
    public Guid? PreparedByUserId { get; private set; }
    public DateTimeOffset? StatusChangedAt { get; private set; }
    public Guid? StatusChangedByUserId { get; private set; }
    public string? StatusReason { get; private set; }

    public static OutboxMessage Prepare(Guid patientId, MessageChannel channel, MessageKind kind, string language, string address, string body,
        string idempotencyKey, DateTimeOffset notBefore, Guid? appointmentId, DateTimeOffset? visitStartsAt, Guid? userId) => new()
    {
        PatientId = patientId,
        Channel = channel,
        Kind = kind,
        Language = language,
        Address = address,
        Body = body,
        IdempotencyKey = idempotencyKey,
        NotBefore = notBefore.ToUniversalTime(),
        AppointmentId = appointmentId,
        VisitStartsAt = visitStartsAt?.ToUniversalTime(),
        PreparedByUserId = userId,
    };

    public void Close(MessageStatus status, DateTimeOffset at, Guid? userId, string? reason)
    {
        if (Status != MessageStatus.Prepared || status == MessageStatus.Prepared)
            throw new InvalidOperationException($"Cannot change a message from {Status} to {status}.");
        Status = status;
        StatusChangedAt = at.ToUniversalTime();
        StatusChangedByUserId = userId;
        StatusReason = string.IsNullOrWhiteSpace(reason) ? null : reason.Trim();
    }
}
