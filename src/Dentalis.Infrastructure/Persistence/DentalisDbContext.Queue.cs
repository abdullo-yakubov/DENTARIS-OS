using Dentalis.Application;
using Dentalis.Domain.Messaging;
using Dentalis.Domain.Organizations;
using Dentalis.Domain.Patients;
using Dentalis.Domain.Scheduling;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;

namespace Dentalis.Infrastructure.Persistence;

public sealed partial class DentalisDbContext
{
    public DbSet<QueueTicket> QueueTickets => Set<QueueTicket>();
    public DbSet<QueueCall> QueueCalls => Set<QueueCall>();
    public DbSet<QueueBoard> QueueBoards => Set<QueueBoard>();
    public DbSet<ConsentRecord> ConsentRecords => Set<ConsentRecord>();
    public DbSet<MessageTemplate> MessageTemplates => Set<MessageTemplate>();
    public DbSet<MessagingSettings> MessagingSettings => Set<MessagingSettings>();
    public DbSet<OutboxMessage> OutboxMessages => Set<OutboxMessage>();

    public async Task LockQueueAsync(CancellationToken ct = default)
    {
        var key = $"queue:{CurrentOrganizationId}";
        await Database.ExecuteSqlAsync($"SELECT pg_advisory_xact_lock(hashtextextended({key}, 0))", ct);
    }

    public async Task<bool> TryAddOutboxMessageAsync(OutboxMessage message, CancellationToken ct = default)
    {
        OutboxMessages.Add(message);
        try
        {
            await SaveChangesAsync(ct);
            return true;
        }
        catch (ConflictException)
        {
            Entry(message).State = EntityState.Detached;
            if (await OutboxMessages.AnyAsync(x => x.IdempotencyKey == message.IdempotencyKey, ct)) return false;
            throw;
        }
    }

    partial void ConfigureQueue(ModelBuilder b)
    {
        b.Entity<QueueTicket>(e =>
        {
            e.Property(x => x.Code).HasMaxLength(8);
            e.Property(x => x.State).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.Place).HasMaxLength(220);
            e.Property<uint>("xmin").IsRowVersion();
            e.HasIndex(x => new { x.OrganizationId, x.ClinicId, x.LocalDate, x.Number }).IsUnique();
            e.HasIndex(x => new { x.OrganizationId, x.AppointmentId, x.LocalDate }).IsUnique();
            e.HasOne<Clinic>().WithMany().HasForeignKey(x => x.ClinicId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<Appointment>().WithMany().HasForeignKey(x => x.AppointmentId).OnDelete(DeleteBehavior.Restrict);
            e.HasQueryFilter(x => x.OrganizationId == CurrentOrganizationId);
        });
        b.Entity<QueueCall>(e =>
        {
            e.Property(x => x.Place).HasMaxLength(220);
            e.HasIndex(x => new { x.OrganizationId, x.TicketId });
            e.HasOne<QueueTicket>().WithMany().HasForeignKey(x => x.TicketId).OnDelete(DeleteBehavior.Restrict);
            e.HasQueryFilter(x => x.OrganizationId == CurrentOrganizationId);
        });
        b.Entity<QueueBoard>(e =>
        {
            e.Property(x => x.TokenHash).HasMaxLength(64);
            e.Property(x => x.Title).HasMaxLength(100);
            e.Property(x => x.Languages).HasMaxLength(32);
            e.HasIndex(x => x.TokenHash).IsUnique();
            e.HasIndex(x => new { x.OrganizationId, x.ClinicId }).IsUnique();
            e.HasOne<Clinic>().WithMany().HasForeignKey(x => x.ClinicId).OnDelete(DeleteBehavior.Restrict);
            e.HasQueryFilter(x => x.OrganizationId == CurrentOrganizationId);
        });
        b.Entity<ConsentRecord>(e =>
        {
            e.Property(x => x.Channel).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.Source).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.Note).HasMaxLength(300);
            e.HasIndex(x => new { x.OrganizationId, x.PatientId, x.RecordedAt });
            e.HasOne<Patient>().WithMany().HasForeignKey(x => x.PatientId).OnDelete(DeleteBehavior.Restrict);
            e.HasQueryFilter(x => x.OrganizationId == CurrentOrganizationId);
        });
        b.Entity<MessageTemplate>(e =>
        {
            e.Property(x => x.Kind).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.Language).HasMaxLength(5);
            e.Property(x => x.Body).HasMaxLength(MessageTexts.MaxBodyLength);
            e.HasIndex(x => new { x.OrganizationId, x.Kind, x.Language }).IsUnique();
            e.HasQueryFilter(x => x.OrganizationId == CurrentOrganizationId);
        });
        b.Entity<MessagingSettings>(e =>
        {
            e.HasIndex(x => x.OrganizationId).IsUnique();
            e.HasQueryFilter(x => x.OrganizationId == CurrentOrganizationId);
        });
        b.Entity<OutboxMessage>(e =>
        {
            e.Property(x => x.Channel).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.Kind).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.Language).HasMaxLength(5);
            e.Property(x => x.Address).HasMaxLength(254);
            // Placeholders expand, so the rendered text may be longer than the template.
            e.Property(x => x.Body).HasMaxLength(2000);
            e.Property(x => x.IdempotencyKey).HasMaxLength(200);
            e.Property(x => x.StatusReason).HasMaxLength(300);
            e.Property<uint>("xmin").IsRowVersion();
            e.HasIndex(x => new { x.OrganizationId, x.IdempotencyKey }).IsUnique();
            e.HasIndex(x => new { x.OrganizationId, x.Status, x.CreatedAt });
            e.HasIndex(x => new { x.OrganizationId, x.PatientId });
            e.HasOne<Patient>().WithMany().HasForeignKey(x => x.PatientId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<Appointment>().WithMany().HasForeignKey(x => x.AppointmentId).OnDelete(DeleteBehavior.Restrict);
            e.HasQueryFilter(x => x.OrganizationId == CurrentOrganizationId);
        });
    }

    partial void GuardQueue(EntityEntry entry)
    {
        if (entry.State is not (EntityState.Modified or EntityState.Deleted)) return;
        var allowed = entry.Entity switch
        {
            QueueCall => false,
            // A merge of duplicate cards may move the history to the surviving patient; nothing else about it changes.
            ConsentRecord => entry.State == EntityState.Modified && entry.Properties.All(p =>
                !p.IsModified || p.Metadata.Name is nameof(ConsentRecord.PatientId) or nameof(ConsentRecord.UpdatedAt)),
            QueueTicket or QueueBoard or OutboxMessage => entry.State == EntityState.Modified,
            _ => true,
        };
        if (!allowed) throw new ConflictException("This record is history and cannot be changed or deleted.");
    }
}
