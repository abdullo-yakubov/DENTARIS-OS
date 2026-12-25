using Tabassum.Domain.Documents;
using Tabassum.Domain.Finance;
using Tabassum.Domain.Scheduling;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;

namespace Tabassum.Infrastructure.Persistence;

public sealed partial class TabassumDbContext
{
    public DbSet<PaymentAttribution> PaymentAttributions => Set<PaymentAttribution>();
    public DbSet<PayrollMoneyShare> PayrollMoneyShares => Set<PayrollMoneyShare>();

    public Task LockAsync(string key, CancellationToken ct) =>
        Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock(hashtextextended({key}, 0))", ct);

    partial void ConfigureBackoffice(ModelBuilder b)
    {
        b.Entity<PayRule>(e =>
        {
            e.Property(x => x.Basis).HasConversion<string>().HasMaxLength(16).HasDefaultValue(PayBasis.Work);
            e.Property(x => x.Version).HasDefaultValue(1);
            e.Property(x => x.Reason).HasMaxLength(300);
            // Several versions per date are allowed now; the version makes each one unique.
            e.HasIndex(x => new { x.OrganizationId, x.UserId, x.EffectiveFrom }).IsUnique(false);
            e.HasIndex(x => new { x.OrganizationId, x.UserId, x.EffectiveFrom, x.Version }).IsUnique();
        });
        b.Entity<PaymentAttribution>(e =>
        {
            e.Property(x => x.Reason).HasMaxLength(300);
            e.HasOne<InvoiceLine>().WithMany().HasForeignKey(x => x.InvoiceLineId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => new { x.OrganizationId, x.InvoiceLineId, x.Version }).IsUnique();
            e.HasQueryFilter(x => x.OrganizationId == CurrentOrganizationId);
        });
        b.Entity<PayrollMoneyShare>(e =>
        {
            e.Property(x => x.Amount).HasPrecision(18, 2);
            e.HasOne<PayrollRun>().WithMany().HasForeignKey(x => x.RunId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<InvoiceLine>().WithMany().HasForeignKey(x => x.InvoiceLineId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => new { x.OrganizationId, x.RunId, x.InvoiceLineId, x.UserId }).IsUnique();
            e.HasIndex(x => new { x.OrganizationId, x.InvoiceLineId });
            e.HasQueryFilter(x => x.OrganizationId == CurrentOrganizationId);
        });
        b.Entity<OnlineBookingSettings>().Property(x => x.HoldMinutes).HasDefaultValue(Tabassum.Domain.Scheduling.OnlineBookingSettings.DefaultHoldMinutes).HasSentinel(-1);
        b.Entity<PatientDocument>(e =>
        {
            e.HasIndex(x => new { x.OrganizationId, x.ReplacesId }).IsUnique().HasFilter("\"ReplacesId\" IS NOT NULL");
            e.HasOne<PatientDocument>().WithMany().HasForeignKey(x => x.ReplacesId).OnDelete(DeleteBehavior.Restrict);
        });
    }

    partial void GuardBackoffice(EntityEntry entry)
    {
        if (entry.Entity is PaymentAttribution && entry.State is EntityState.Modified or EntityState.Deleted)
            throw new InvalidOperationException("Attributions are append-only.");
        if (entry.Entity is PayrollMoneyShare share && entry.State is EntityState.Added or EntityState.Modified or EntityState.Deleted
            && (entry.State == EntityState.Modified
                || Set<PayrollRun>().IgnoreQueryFilters().AsNoTracking().Any(r => r.Id == share.RunId && r.Status != PayrollStatus.Draft)))
            throw new InvalidOperationException("Lines of a posted or closed payroll are immutable.");
    }
}
