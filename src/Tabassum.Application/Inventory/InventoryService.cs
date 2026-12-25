using Tabassum.Application.Abstractions;
using Tabassum.Application.Scheduling;
using Tabassum.Contracts;
using Tabassum.Domain.Inventory;
using Microsoft.EntityFrameworkCore;

namespace Tabassum.Application.Inventory;

/// <summary>
/// Stock control: receipts into batches, FEFO issue (first-expiry-first-out; expired batches are never issued) and
/// justified write-offs. Every quantity change writes an immutable <see cref="StockMovement"/> in the same transaction.
/// Permissions (inventory.read / inventory.write) are enforced at the API edge; tenant isolation by the persistence layer.
/// </summary>
public sealed class InventoryService(IAppDbContext db, ITenantContext tenant, IAuditWriter audit, TimeProvider clock)
{
    private const decimal MaxQuantity = 1_000_000m;

    public async Task<IReadOnlyList<StockItemDto>> ListAsync(CancellationToken ct)
    {
        var today = await TodayAsync(ct);
        var items = await db.StockItems.AsNoTracking().Where(i => !i.IsArchived).OrderBy(i => i.Name).ToListAsync(ct);
        var batches = await db.StockBatches.AsNoTracking().Where(b => b.Remaining > 0)
            .Select(b => new { b.ItemId, b.Remaining, b.ExpiresOn }).ToListAsync(ct);
        return items.Select(i =>
        {
            var own = batches.Where(b => b.ItemId == i.Id).ToList();
            var valid = own.Where(b => b.ExpiresOn is null || b.ExpiresOn >= today).ToList();
            var onHand = valid.Sum(b => b.Remaining);
            return new StockItemDto(i.Id, i.Name, i.Unit, i.MinLevel, onHand, own.Sum(b => b.Remaining) - onHand,
                valid.Where(b => b.ExpiresOn is not null).Select(b => b.ExpiresOn).Min(), onHand <= i.MinLevel);
        }).ToList();
    }

    public async Task<StockItemDto> CreateAsync(StockItemInput input, CancellationToken ct)
    {
        new Validator().Required(input.Name, nameof(input.Name), 200).Required(input.Unit, nameof(input.Unit), 16)
            .Check(input.MinLevel is >= 0 and <= MaxQuantity, nameof(input.MinLevel), "Out of range.").ThrowIfInvalid();
        var item = Domain(() => StockItem.Create(input.Name, input.Unit, input.MinLevel));
        db.StockItems.Add(item);
        audit.Record("inventory.item.created", nameof(StockItem), item.Id.ToString());
        await db.SaveChangesAsync(ct);
        return new StockItemDto(item.Id, item.Name, item.Unit, item.MinLevel, 0, 0, null, 0 <= item.MinLevel);
    }

    public async Task<IReadOnlyList<StockBatchDto>> BatchesAsync(Guid itemId, CancellationToken ct)
    {
        await EnsureItemAsync(itemId, ct);
        var today = await TodayAsync(ct);
        var rows = await db.StockBatches.AsNoTracking().Where(b => b.ItemId == itemId)
            .OrderBy(b => b.ExpiresOn == null).ThenBy(b => b.ExpiresOn).ThenBy(b => b.CreatedAt).ToListAsync(ct);
        return rows.Select(b => new StockBatchDto(b.Id, b.BatchNumber, b.ExpiresOn, b.Received, b.Remaining, b.UnitCost, b.IsExpired(today))).ToList();
    }

    public async Task<StockBatchDto> ReceiveAsync(Guid itemId, ReceiveStockRequest r, CancellationToken ct)
    {
        await EnsureItemAsync(itemId, ct);
        var today = await TodayAsync(ct);
        new Validator().Required(r.BatchNumber, nameof(r.BatchNumber), 64)
            .Check(r.Quantity > 0 && r.Quantity <= MaxQuantity, nameof(r.Quantity), "Must be between 0 and 1,000,000.")
            .Check(r.UnitCost is >= 0 and <= 100_000_000m, nameof(r.UnitCost), "Out of range.")
            .Check(r.ExpiresOn is null || r.ExpiresOn >= today, nameof(r.ExpiresOn), "The batch is already expired.").ThrowIfInvalid();
        var batch = Domain(() => StockBatch.Create(itemId, r.BatchNumber, r.ExpiresOn, r.Quantity, r.UnitCost));
        db.StockBatches.Add(batch);
        db.StockMovements.Add(StockMovement.Create(itemId, batch.Id, MovementKind.Receipt, r.Quantity, null, RequireUser()));
        audit.Record("inventory.received", nameof(StockBatch), batch.Id.ToString());
        await db.SaveChangesAsync(ct);
        return new StockBatchDto(batch.Id, batch.BatchNumber, batch.ExpiresOn, batch.Received, batch.Remaining, batch.UnitCost, false);
    }

    /// <summary>FEFO issue: takes from the batch that expires first, spilling into the next ones. Expired batches are skipped.</summary>
    public async Task<IReadOnlyList<StockMovementDto>> IssueAsync(Guid itemId, IssueStockRequest r, CancellationToken ct)
    {
        await EnsureItemAsync(itemId, ct);
        new Validator().Check(r.Quantity > 0 && r.Quantity <= MaxQuantity, nameof(r.Quantity), "Must be between 0 and 1,000,000.")
            .Optional(r.Reason, nameof(r.Reason), 500).ThrowIfInvalid();
        var today = await TodayAsync(ct);
        var batches = (await db.StockBatches.Where(b => b.ItemId == itemId && b.Remaining > 0).ToListAsync(ct))
            .Where(b => !b.IsExpired(today))
            .OrderBy(b => b.ExpiresOn is null).ThenBy(b => b.ExpiresOn).ThenBy(b => b.CreatedAt).ToList();
        if (batches.Sum(b => b.Remaining) < r.Quantity) throw new ConflictException("Not enough non-expired stock.");

        var user = RequireUser(); var left = r.Quantity; var moves = new List<StockMovement>();
        foreach (var b in batches)
        {
            if (left <= 0) break;
            var take = Math.Min(left, b.Remaining);
            Domain(() => b.Take(take));
            var m = StockMovement.Create(itemId, b.Id, MovementKind.Issue, take, r.Reason, user);
            moves.Add(m); db.StockMovements.Add(m); left -= take;
        }
        audit.Record("inventory.issued", nameof(StockItem), itemId.ToString());
        await db.SaveChangesAsync(ct);
        return moves.Select(m => ToDto(m, batches.First(b => b.Id == m.BatchId).BatchNumber)).ToList();
    }

    /// <summary>Writes off a batch (all of it, or a quantity): expired, damaged, lost. A reason is mandatory.</summary>
    public async Task<StockMovementDto> WriteOffAsync(Guid itemId, Guid batchId, WriteOffRequest r, CancellationToken ct)
    {
        new Validator().Required(r.Reason, nameof(r.Reason), 500)
            .Check(r.Quantity is null || (r.Quantity > 0 && r.Quantity <= MaxQuantity), nameof(r.Quantity), "Must be positive.").ThrowIfInvalid();
        var b = await db.StockBatches.SingleOrDefaultAsync(x => x.Id == batchId && x.ItemId == itemId, ct) ?? throw new NotFoundException();
        var qty = r.Quantity ?? b.Remaining;
        if (qty <= 0) throw new ConflictException("The batch is already empty.");
        Domain(() => b.Take(qty));
        var m = StockMovement.Create(itemId, batchId, MovementKind.WriteOff, qty, r.Reason, RequireUser());
        db.StockMovements.Add(m);
        audit.Record("inventory.written_off", nameof(StockBatch), batchId.ToString());
        await db.SaveChangesAsync(ct);
        return ToDto(m, b.BatchNumber);
    }

    public async Task<IReadOnlyList<StockMovementDto>> MovementsAsync(Guid itemId, CancellationToken ct)
    {
        await EnsureItemAsync(itemId, ct);
        var rows = await (from m in db.StockMovements.AsNoTracking()
                          join b in db.StockBatches.AsNoTracking() on m.BatchId equals b.Id
                          where m.ItemId == itemId
                          orderby m.CreatedAt descending
                          select new { m, b.BatchNumber }).Take(200).ToListAsync(ct);
        return rows.Select(x => ToDto(x.m, x.BatchNumber)).ToList();
    }

    private static StockMovementDto ToDto(StockMovement m, string batch) => new(m.Id, m.BatchId, batch, m.Kind.ToString(), m.Quantity, m.Reason, m.UserId, m.CreatedAt);
    private Task<DateOnly> TodayAsync(CancellationToken ct) => db.TodayAsync(clock, ct);
    private Guid RequireUser() => tenant.UserId ?? throw new ForbiddenException("No user in context.");
    private async Task EnsureItemAsync(Guid id, CancellationToken ct)
    { if (!await db.StockItems.AnyAsync(i => i.Id == id, ct)) throw new NotFoundException(); }

    private static T Domain<T>(Func<T> f)
    {
        try { return f(); }
        catch (InvalidOperationException ex) { throw new ConflictException(ex.Message); }
        catch (ArgumentException ex) { throw new ValidationFailedException(new Dictionary<string, string[]> { [ex.ParamName ?? "request"] = [ex.Message] }); }
    }
    private static void Domain(Action a) => Domain<object?>(() => { a(); return null; });
}
