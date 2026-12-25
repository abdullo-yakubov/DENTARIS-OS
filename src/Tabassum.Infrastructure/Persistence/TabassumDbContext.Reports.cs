using Tabassum.Domain.Clinical;
using Tabassum.Domain.Finance;
using Tabassum.Domain.Patients;
using Microsoft.EntityFrameworkCore;

namespace Tabassum.Infrastructure.Persistence;

public sealed partial class TabassumDbContext
{
    /// <summary>Indexes for the period filters of the reports and dashboard.</summary>
    partial void ConfigureReports(ModelBuilder b)
    {
        b.Entity<Payment>().HasIndex(x => new { x.OrganizationId, x.CreatedAt });
        b.Entity<Invoice>().HasIndex(x => new { x.OrganizationId, x.IssuedAt });
        b.Entity<TreatmentPlanItem>().HasIndex(x => new { x.OrganizationId, x.DoneAt });
        b.Entity<TreatmentPlan>().HasIndex(x => new { x.OrganizationId, x.CreatedAt });
        b.Entity<Patient>().HasIndex(x => new { x.OrganizationId, x.CreatedAt });
    }
}
