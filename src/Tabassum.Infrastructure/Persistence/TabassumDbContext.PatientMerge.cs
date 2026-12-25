using Tabassum.Domain.Clinical;
using Tabassum.Domain.Patients;
using Tabassum.Domain.Scheduling;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;

namespace Tabassum.Infrastructure.Persistence;

public sealed partial class TabassumDbContext
{
    public DbSet<PatientMerge> PatientMerges => Set<PatientMerge>();
    public DbSet<PatientMergeRow> PatientMergeRows => Set<PatientMergeRow>();
    public DbSet<PatientDuplicateDismissal> PatientDuplicateDismissals => Set<PatientDuplicateDismissal>();

    partial void ConfigurePatientMerge(ModelBuilder b)
    {
        b.Entity<Patient>(e =>
        {
            e.HasOne<Patient>().WithMany().HasForeignKey(x => x.MergedIntoId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<PatientFile>(e =>
        {
            e.ToTable(t => t.HasCheckConstraint("ck_patient_files_tooth", "\"ToothFdi\" IS NULL OR \"ToothFdi\" BETWEEN 11 AND 85"));
            e.Property(x => x.Description).HasMaxLength(PatientFile.MaxDescription);
            e.HasOne<Appointment>().WithMany().HasForeignKey(x => x.AppointmentId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<PatientMerge>(e =>
        {
            e.Property(x => x.Reason).HasMaxLength(PatientMerge.MaxReason);
            e.Property(x => x.UndoReason).HasMaxLength(PatientMerge.MaxReason);
            e.Property<uint>("xmin").IsRowVersion();
            e.HasOne<Patient>().WithMany().HasForeignKey(x => x.MasterPatientId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<Patient>().WithMany().HasForeignKey(x => x.MergedPatientId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => x.MergedPatientId).IsUnique().HasFilter("\"UndoneAt\" IS NULL");
            e.HasIndex(x => new { x.OrganizationId, x.MergedAt });
            e.HasQueryFilter(x => x.OrganizationId == CurrentOrganizationId);
        });
        b.Entity<PatientMergeRow>(e =>
        {
            e.Property(x => x.EntityName).HasMaxLength(100);
            e.HasOne<PatientMerge>().WithMany().HasForeignKey(x => x.MergeId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => new { x.MergeId, x.EntityName });
            e.HasQueryFilter(x => x.OrganizationId == CurrentOrganizationId);
        });
        b.Entity<PatientDuplicateDismissal>(e =>
        {
            e.HasOne<Patient>().WithMany().HasForeignKey(x => x.PatientAId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<Patient>().WithMany().HasForeignKey(x => x.PatientBId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => new { x.OrganizationId, x.PatientAId, x.PatientBId }).IsUnique();
            e.HasQueryFilter(x => x.OrganizationId == CurrentOrganizationId);
        });
    }

    partial void GuardPatientMerge(EntityEntry entry)
    {
        if (entry.Entity is PatientMergeRow && entry.State is EntityState.Modified or EntityState.Deleted)
            throw new InvalidOperationException("The merge journal is append-only.");
        if (entry.Entity is PatientMerge)
        {
            if (entry.State == EntityState.Deleted) throw new InvalidOperationException("Merge records cannot be deleted.");
            if (entry.State == EntityState.Modified)
            {
                var alreadyUndone = entry.Property(nameof(PatientMerge.UndoneAt)).OriginalValue is not null;
                var onlyUndo = entry.Properties.Where(p => p.IsModified).All(p => p.Metadata.Name is
                    nameof(PatientMerge.UndoneAt) or nameof(PatientMerge.UndoneById) or nameof(PatientMerge.UndoReason) or nameof(PatientMerge.UpdatedAt));
                if (alreadyUndone || !onlyUndo) throw new InvalidOperationException("A merge record can only be marked as undone once.");
            }
        }
    }
}
