using Tabassum.Domain.Security;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;

namespace Tabassum.Infrastructure.Persistence;

public sealed partial class TabassumDbContext
{
    public DbSet<MfaPolicy> MfaPolicies => Set<MfaPolicy>();

    partial void ConfigureSecurity(ModelBuilder b)
    {
        b.Entity<AuditEntry>().Property(x => x.Reason).HasMaxLength(500);
        b.Entity<MfaPolicy>(e =>
        {
            e.ToTable("MfaPolicies", t => t.HasCheckConstraint("ck_mfa_policies_grace", "\"GracePeriodDays\" BETWEEN 0 AND 90"));
            e.Property(x => x.Requirements).HasMaxLength(500);
            e.Property<uint>("xmin").IsRowVersion();
            e.HasIndex(x => x.OrganizationId).IsUnique();
            e.HasQueryFilter(x => x.OrganizationId == CurrentOrganizationId);
        });
    }

    partial void GuardSecurity(EntityEntry entry)
    {
        // Switching the policy off is an audited update, never a deletion.
        if (entry.Entity is MfaPolicy && entry.State == EntityState.Deleted)
            throw new InvalidOperationException("The MFA policy cannot be deleted; clear its required roles instead.");
    }
}
