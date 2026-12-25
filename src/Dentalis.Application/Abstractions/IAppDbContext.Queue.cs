using Dentalis.Domain.Messaging;
using Dentalis.Domain.Scheduling;
using Microsoft.EntityFrameworkCore;

namespace Dentalis.Application.Abstractions;

public partial interface IAppDbContext
{
    DbSet<QueueTicket> QueueTickets { get; }
    DbSet<QueueCall> QueueCalls { get; }
    DbSet<QueueBoard> QueueBoards { get; }
    DbSet<ConsentRecord> ConsentRecords { get; }
    DbSet<MessageTemplate> MessageTemplates { get; }
    DbSet<MessagingSettings> MessagingSettings { get; }
    DbSet<OutboxMessage> OutboxMessages { get; }

    /// <summary>Serializes ticket numbering of one organization until the current transaction ends.</summary>
    Task LockQueueAsync(CancellationToken ct = default);

    /// <summary>Adds and saves a message; false when the idempotency key is already taken (nothing of it stays tracked).</summary>
    Task<bool> TryAddOutboxMessageAsync(OutboxMessage message, CancellationToken ct = default);
}
