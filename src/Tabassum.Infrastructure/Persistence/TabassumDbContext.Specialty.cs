using Tabassum.Domain.Clinical.Specialty;
using Tabassum.Domain.Patients;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Tabassum.Infrastructure.Persistence;

public sealed partial class TabassumDbContext
{
    public DbSet<PerioExam> PerioExams => Set<PerioExam>();
    public DbSet<EndoRecord> EndoRecords => Set<EndoRecord>();
    public DbSet<ImplantRecord> ImplantRecords => Set<ImplantRecord>();
    public DbSet<ImplantEvent> ImplantEvents => Set<ImplantEvent>();
    public DbSet<OrthoRecord> OrthoRecords => Set<OrthoRecord>();
    public DbSet<OrthoVisit> OrthoVisits => Set<OrthoVisit>();

    partial void ConfigureSpecialty(ModelBuilder b)
    {
        b.Entity<PerioExam>(e =>
        {
            ConfigureChart(e);
            e.HasQueryFilter(x => x.OrganizationId == CurrentOrganizationId);
            e.Ignore(x => x.Teeth);
            e.Property(x => x.Notes).HasMaxLength(2000);
            e.Property(x => x.TeethJson).HasColumnType("jsonb");
        });
        b.Entity<EndoRecord>(e =>
        {
            ConfigureChart(e);
            e.HasQueryFilter(x => x.OrganizationId == CurrentOrganizationId);
            e.Ignore(x => x.Data);
            e.Property(x => x.Notes).HasMaxLength(2000);
            e.Property(x => x.PulpJson).HasColumnType("jsonb");
            e.Property(x => x.PeriapicalJson).HasColumnType("jsonb");
            e.Property(x => x.CanalsJson).HasColumnType("jsonb");
            e.Property(x => x.SessionsJson).HasColumnType("jsonb");
        });
        b.Entity<ImplantRecord>(e =>
        {
            ConfigureChart(e);
            e.HasQueryFilter(x => x.OrganizationId == CurrentOrganizationId);
            e.Property(x => x.System).HasMaxLength(200);
            e.Property(x => x.LotNumber).HasMaxLength(100);
            e.Property(x => x.Notes).HasMaxLength(2000);
            e.Property(x => x.Diameter).HasPrecision(5, 2);
            e.Property(x => x.Length).HasPrecision(5, 2);
            e.Property(x => x.InsertionTorque).HasPrecision(5, 1);
        });
        b.Entity<OrthoRecord>(e =>
        {
            ConfigureChart(e);
            e.HasQueryFilter(x => x.OrganizationId == CurrentOrganizationId);
            e.Property(x => x.AngleRight).HasMaxLength(8);
            e.Property(x => x.AngleLeft).HasMaxLength(8);
            e.Property(x => x.Appliance).HasMaxLength(200);
            e.Property(x => x.Notes).HasMaxLength(2000);
            e.Property(x => x.Overjet).HasPrecision(5, 2);
            e.Property(x => x.Overbite).HasPrecision(5, 2);
            e.Property(x => x.CrowdingUpper).HasPrecision(5, 2);
            e.Property(x => x.CrowdingLower).HasPrecision(5, 2);
        });
        b.Entity<ImplantEvent>(e =>
        {
            e.HasQueryFilter(x => x.OrganizationId == CurrentOrganizationId);
            e.Property(x => x.Stage).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.Note).HasMaxLength(500);
            e.HasIndex(x => new { x.OrganizationId, x.SeriesId, x.Sequence }).IsUnique();
            e.HasIndex(x => new { x.OrganizationId, x.PatientId });
            e.HasOne<Patient>().WithMany().HasForeignKey(x => x.PatientId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<OrthoVisit>(e =>
        {
            e.HasQueryFilter(x => x.OrganizationId == CurrentOrganizationId);
            e.Property(x => x.UpperWire).HasMaxLength(100);
            e.Property(x => x.LowerWire).HasMaxLength(100);
            e.Property(x => x.Notes).HasMaxLength(2000);
            e.HasIndex(x => new { x.OrganizationId, x.SeriesId });
            e.HasIndex(x => new { x.OrganizationId, x.PatientId });
            e.HasOne<Patient>().WithMany().HasForeignKey(x => x.PatientId).OnDelete(DeleteBehavior.Restrict);
        });
    }

    private static void ConfigureChart<T>(EntityTypeBuilder<T> e) where T : ChartRecord
    {
        e.Property<uint>("xmin").IsRowVersion();
        e.Property(x => x.State).HasConversion<string>().HasMaxLength(16);
        e.Property(x => x.CorrectionReason).HasMaxLength(500);
        e.HasIndex(x => new { x.OrganizationId, x.PatientId });
        e.HasIndex(x => new { x.OrganizationId, x.SeriesId, x.Revision }).IsUnique();
        e.HasOne<Patient>().WithMany().HasForeignKey(x => x.PatientId).OnDelete(DeleteBehavior.Restrict);
    }

    partial void GuardSpecialty(EntityEntry entry)
    {
        if (entry.Entity is ImplantEvent or OrthoVisit && entry.State is EntityState.Modified or EntityState.Deleted)
            throw new InvalidOperationException("Implant events and orthodontic visits are append-only.");
        if (entry.Entity is ChartRecord && (entry.State == EntityState.Deleted
                || (entry.State == EntityState.Modified
                    && entry.OriginalValues.GetValue<ChartState>(nameof(ChartRecord.State)) != ChartState.Draft)))
            throw new InvalidOperationException("Finalized specialty records are immutable and charts are never deleted.");
    }
}
