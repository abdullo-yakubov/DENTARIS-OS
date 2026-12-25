using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;

namespace Dentalis.Infrastructure.Persistence;

/// <summary>
/// Extension points for vertical modules. Each module keeps its sets, mapping and write guards in its own
/// <c>DentalisDbContext.{Module}.cs</c>. A hook that a module does not implement is removed by the compiler.
/// </summary>
public sealed partial class DentalisDbContext
{
    private void ConfigureModules(ModelBuilder b)
    {
        ConfigureSpecialty(b);
        ConfigureQueue(b);
        ConfigureReports(b);
        ConfigurePatientMerge(b);
        ConfigureSecurity(b);
        ConfigureBackoffice(b);
        ConfigureCareTasks(b);
    }

    private void GuardModules(EntityEntry entry)
    {
        GuardSpecialty(entry);
        GuardQueue(entry);
        GuardReports(entry);
        GuardPatientMerge(entry);
        GuardSecurity(entry);
        GuardBackoffice(entry);
        GuardCareTasks(entry);
    }

    partial void ConfigureSpecialty(ModelBuilder b);
    partial void ConfigureQueue(ModelBuilder b);
    partial void ConfigureReports(ModelBuilder b);
    partial void ConfigurePatientMerge(ModelBuilder b);
    partial void ConfigureSecurity(ModelBuilder b);
    partial void ConfigureBackoffice(ModelBuilder b);
    partial void ConfigureCareTasks(ModelBuilder b);

    partial void GuardSpecialty(EntityEntry entry);
    partial void GuardQueue(EntityEntry entry);
    partial void GuardReports(EntityEntry entry);
    partial void GuardPatientMerge(EntityEntry entry);
    partial void GuardSecurity(EntityEntry entry);
    partial void GuardBackoffice(EntityEntry entry);
    partial void GuardCareTasks(EntityEntry entry);
}
