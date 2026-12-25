using Dentalis.Domain.Tasks;
using Microsoft.EntityFrameworkCore;

namespace Dentalis.Application.Abstractions;

public partial interface IAppDbContext
{
    DbSet<CareTask> CareTasks { get; }
    DbSet<CareTaskEvent> CareTaskEvents { get; }
    DbSet<TaskRuleSetting> TaskRuleSettings { get; }
    DbSet<SterilizationUse> SterilizationUses { get; }
    DbSet<SterilizationRecall> SterilizationRecalls { get; }
}
