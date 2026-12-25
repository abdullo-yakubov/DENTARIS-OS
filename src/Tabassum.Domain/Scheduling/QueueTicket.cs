using Tabassum.Domain.Common;

namespace Tabassum.Domain.Scheduling;

/// <summary>Stored state of a ticket. "In service" is not stored: it follows the appointment being in progress.</summary>
public enum QueueState { Waiting, Called, Done, Skipped }

/// <summary>A place in the live queue of one clinic on one local day. The code is what the public board shows instead of a name.</summary>
public sealed class QueueTicket : Entity, ITenantOwned
{
    public Guid OrganizationId { get; set; }
    public Guid ClinicId { get; private set; }
    public Guid AppointmentId { get; private set; }
    public DateOnly LocalDate { get; private set; }
    public int Number { get; private set; }
    public string Code { get; private set; } = string.Empty;
    public QueueState State { get; private set; }
    public DateTimeOffset ArrivedAt { get; private set; }
    public DateTimeOffset? CalledAt { get; private set; }
    public DateTimeOffset? FinishedAt { get; private set; }
    public Guid? ChairId { get; private set; }
    /// <summary>Room and chair label as it was announced.</summary>
    public string? Place { get; private set; }
    public int CallCount { get; private set; }

    public static QueueTicket Issue(Guid clinicId, Guid appointmentId, DateOnly localDate, int number, DateTimeOffset arrivedAt) => new()
    {
        ClinicId = clinicId,
        AppointmentId = appointmentId,
        LocalDate = localDate,
        Number = number,
        Code = QueueNumbering.Code(number),
        ArrivedAt = arrivedAt,
    };

    public void Call(DateTimeOffset at, Guid? chairId, string? place)
    {
        if (State is not (QueueState.Waiting or QueueState.Called)) throw new InvalidOperationException($"Cannot call a ticket that is {State}.");
        State = QueueState.Called;
        CalledAt = at.ToUniversalTime();
        ChairId = chairId;
        Place = place;
        CallCount++;
    }

    public void Skip(DateTimeOffset at)
    {
        if (State is not (QueueState.Waiting or QueueState.Called)) throw new InvalidOperationException($"Cannot skip a ticket that is {State}.");
        State = QueueState.Skipped;
        FinishedAt = at.ToUniversalTime();
    }

    public void ReturnToQueue()
    {
        if (State is not (QueueState.Skipped or QueueState.Called)) throw new InvalidOperationException($"Cannot return a ticket that is {State}.");
        State = QueueState.Waiting;
        CalledAt = null;
        FinishedAt = null;
        ChairId = null;
        Place = null;
    }

    public void Finish(DateTimeOffset at)
    {
        if (State == QueueState.Done) throw new InvalidOperationException("The ticket is already done.");
        State = QueueState.Done;
        FinishedAt = at.ToUniversalTime();
    }
}

/// <summary>Append-only record of one call: who called, when and to which place.</summary>
public sealed class QueueCall : Entity, ITenantOwned
{
    public Guid OrganizationId { get; set; }
    public Guid TicketId { get; private set; }
    public DateTimeOffset CalledAt { get; private set; }
    public Guid? CalledByUserId { get; private set; }
    public Guid? ChairId { get; private set; }
    public string? Place { get; private set; }
    public bool IsRecall { get; private set; }

    public static QueueCall For(QueueTicket ticket, Guid? userId) => new()
    {
        TicketId = ticket.Id,
        CalledAt = ticket.CalledAt ?? throw new InvalidOperationException("The ticket was not called."),
        CalledByUserId = userId,
        ChairId = ticket.ChairId,
        Place = ticket.Place,
        IsRecall = ticket.CallCount > 1,
    };
}

/// <summary>
/// Settings of the public waiting-room screen of one clinic. The link token is random and only its SHA-256 hash is kept,
/// so a lost link is replaced, never recovered.
/// </summary>
public sealed class QueueBoard : Entity, ITenantOwned
{
    public const string DefaultLanguages = "ru,tg";

    public Guid OrganizationId { get; set; }
    public Guid ClinicId { get; private set; }
    public string? TokenHash { get; private set; }
    public DateTimeOffset? IssuedAt { get; private set; }
    public Guid? IssuedByUserId { get; private set; }
    public string? Title { get; private set; }
    /// <summary>Comma separated language codes, in the order announcements are spoken.</summary>
    public string Languages { get; private set; } = DefaultLanguages;
    public bool ShowWait { get; private set; } = true;
    public bool SoundDefault { get; private set; }

    public static QueueBoard Create(Guid clinicId) => new() { ClinicId = clinicId };

    public void Configure(string? title, IEnumerable<string> languages, bool showWait, bool soundDefault)
    {
        Title = string.IsNullOrWhiteSpace(title) ? null : title.Trim();
        Languages = string.Join(',', languages);
        ShowWait = showWait;
        SoundDefault = soundDefault;
    }

    public void Issue(string tokenHash, DateTimeOffset at, Guid? userId)
    {
        TokenHash = tokenHash;
        IssuedAt = at.ToUniversalTime();
        IssuedByUserId = userId;
    }

    public void Revoke()
    {
        TokenHash = null;
        IssuedAt = null;
        IssuedByUserId = null;
    }
}
