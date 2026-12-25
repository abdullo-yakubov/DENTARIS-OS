using Tabassum.Domain.Finance;
using Microsoft.EntityFrameworkCore;

namespace Tabassum.Application.Abstractions;

public partial interface IAppDbContext
{
    DbSet<PaymentAttribution> PaymentAttributions { get; }
    DbSet<PayrollMoneyShare> PayrollMoneyShares { get; }

    /// <summary>Takes a PostgreSQL advisory lock on the key until the current transaction ends. Call inside a transaction.</summary>
    Task LockAsync(string key, CancellationToken ct);
}
