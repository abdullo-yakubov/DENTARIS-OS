using Dentalis.Domain.Inventory;
using Dentalis.Domain.Patients;
using Dentalis.Domain.Scheduling;
using Dentalis.Domain.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;

namespace Dentalis.Infrastructure.Persistence;

public sealed partial class DentalisDbContext
{
    public DbSet<CareTask> CareTasks => Set<CareTask>();
    public DbSet<CareTaskEvent> CareTaskEvents => Set<CareTaskEvent>();
    public DbSet<TaskRuleSetting> TaskRuleSettings => Set<TaskRuleSetting>();
    public DbSet<SterilizationUse> SterilizationUses => Set<SterilizationUse>();
    public DbSet<SterilizationRecall> SterilizationRecalls => Set<SterilizationRecall>();

    partial void ConfigureCareTasks(ModelBuilder b)
    {
        b.Entity<CareTask>(e =>
        {
            e.Property(x => x.Kind).HasConversion<string>().HasMaxLength(32);
            e.Property(x => x.State).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.DedupKey).HasMaxLength(120);
            e.Property(x => x.AssigneeRole).HasMaxLength(32);
            e.Property(x => x.Title).HasMaxLength(CareTask.MaxTitle);
            e.Property(x => x.Note).HasMaxLength(CareTask.MaxNote);
            // Plain text on purpose: jsonb would reorder keys and make every refresh look like a change.
            e.Property(x => x.ParamsJson).HasMaxLength(2000);
            e.Property(x => x.Version).IsConcurrencyToken();
            e.HasIndex(x => new { x.OrganizationId, x.DedupKey }).IsUnique();
            e.HasIndex(x => new { x.OrganizationId, x.State, x.DueOn });
            e.HasIndex(x => new { x.OrganizationId, x.PatientId });
            e.HasOne<Patient>().WithMany().HasForeignKey(x => x.PatientId).OnDelete(DeleteBehavior.Restrict);
            e.HasQueryFilter(x => x.OrganizationId == CurrentOrganizationId);
        });
        b.Entity<CareTaskEvent>(e =>
        {
            e.Property(x => x.Type).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.Text).HasMaxLength(CareTaskEvent.MaxText);
            e.HasIndex(x => new { x.OrganizationId, x.TaskId, x.CreatedAt });
            e.HasOne<CareTask>().WithMany().HasForeignKey(x => x.TaskId).OnDelete(DeleteBehavior.Restrict);
            e.HasQueryFilter(x => x.OrganizationId == CurrentOrganizationId);
        });
        b.Entity<TaskRuleSetting>(e =>
        {
            e.Property(x => x.Kind).HasConversion<string>().HasMaxLength(32);
            e.Property(x => x.AssigneeRole).HasMaxLength(32);
            e.HasIndex(x => new { x.OrganizationId, x.Kind }).IsUnique();
            e.HasQueryFilter(x => x.OrganizationId == CurrentOrganizationId);
        });
        b.Entity<SterilizationUse>(e =>
        {
            e.Property(x => x.Reason).HasMaxLength(500);
            e.HasIndex(x => new { x.OrganizationId, x.AppointmentId });
            e.HasIndex(x => new { x.OrganizationId, x.CycleId });
            e.HasIndex(x => x.ReversesId).IsUnique();
            e.HasOne<SterilizationCycle>().WithMany().HasForeignKey(x => x.CycleId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<Appointment>().WithMany().HasForeignKey(x => x.AppointmentId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<SterilizationUse>().WithMany().HasForeignKey(x => x.ReversesId).OnDelete(DeleteBehavior.Restrict);
            e.HasQueryFilter(x => x.OrganizationId == CurrentOrganizationId);
        });
        b.Entity<SterilizationRecall>(e =>
        {
            e.Property(x => x.Reason).HasMaxLength(500);
            e.HasIndex(x => new { x.OrganizationId, x.CycleId }).IsUnique();
            e.HasOne<SterilizationCycle>().WithMany().HasForeignKey(x => x.CycleId).OnDelete(DeleteBehavior.Restrict);
            e.HasQueryFilter(x => x.OrganizationId == CurrentOrganizationId);
        });
    }

    partial void GuardCareTasks(EntityEntry entry)
    {
        if (entry.Entity is CareTaskEvent or SterilizationUse or SterilizationRecall && entry.State is EntityState.Modified or EntityState.Deleted)
            throw new InvalidOperationException("This history is append-only.");
        if (entry.Entity is CareTask or TaskRuleSetting && entry.State == EntityState.Deleted)
            throw new InvalidOperationException("Tasks and rule settings are never deleted.");
    }
}
