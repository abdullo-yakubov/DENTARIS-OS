using Dentalis.Domain.Common;

namespace Dentalis.Domain.Inventory;

public enum MovementKind { Receipt = 0, Issue = 1, WriteOff = 2 }

/// <summary>A consumable or material tracked by the clinic (anaesthetic, composite, gloves...).</summary>
public sealed class StockItem : Entity, ITenantOwned
{
    public Guid OrganizationId { get; set; }
    public string Name { get; private set; } = string.Empty;
    public string Unit { get; private set; } = string.Empty;
    public decimal MinLevel { get; private set; }
    public bool IsArchived { get; private set; }

    public static StockItem Create(string name, string unit, decimal minLevel)
    {
        if (string.IsNullOrWhiteSpace(name) || name.Trim().Length > 200) throw new ArgumentException("Name is required (max 200).", nameof(name));
        if (string.IsNullOrWhiteSpace(unit) || unit.Trim().Length > 16) throw new ArgumentException("Unit is required (max 16).", nameof(unit));
        if (minLevel < 0) throw new ArgumentException("Minimum level cannot be negative.", nameof(minLevel));
        return new StockItem { Name = name.Trim(), Unit = unit.Trim(), MinLevel = minLevel };
    }

    public void Archive() => IsArchived = true;
}

/// <summary>A received lot. Only <see cref="Remaining"/> changes, and only through <see cref="Take"/>; every change has a <see cref="StockMovement"/>.</summary>
public sealed class StockBatch : Entity, ITenantOwned
{
    public Guid OrganizationId { get; set; }
    public Guid ItemId { get; private set; }
    public string BatchNumber { get; private set; } = string.Empty;
    public DateOnly? ExpiresOn { get; private set; }
    public decimal Received { get; private set; }
    public decimal Remaining { get; private set; }
    public decimal UnitCost { get; private set; }

    public static StockBatch Create(Guid itemId, string batchNumber, DateOnly? expiresOn, decimal quantity, decimal unitCost)
    {
        if (string.IsNullOrWhiteSpace(batchNumber) || batchNumber.Trim().Length > 64) throw new ArgumentException("Batch number is required (max 64).", nameof(batchNumber));
        if (quantity <= 0) throw new ArgumentException("Quantity must be positive.", nameof(quantity));
        if (unitCost < 0) throw new ArgumentException("Cost cannot be negative.", nameof(unitCost));
        return new StockBatch { ItemId = itemId, BatchNumber = batchNumber.Trim(), ExpiresOn = expiresOn, Received = quantity, Remaining = quantity, UnitCost = unitCost };
    }

    public bool IsExpired(DateOnly today) => ExpiresOn is { } e && e < today;

    public void Take(decimal quantity)
    {
        if (quantity <= 0) throw new ArgumentException("Quantity must be positive.", nameof(quantity));
        if (quantity > Remaining) throw new InvalidOperationException("Not enough stock in the batch.");
        Remaining -= quantity;
    }
}

/// <summary>Append-only stock journal: who changed which batch, by how much, and why.</summary>
public sealed class StockMovement : Entity, ITenantOwned
{
    public Guid OrganizationId { get; set; }
    public Guid ItemId { get; private set; }
    public Guid BatchId { get; private set; }
    public MovementKind Kind { get; private set; }
    public decimal Quantity { get; private set; }
    public string? Reason { get; private set; }
    public Guid UserId { get; private set; }

    public static StockMovement Create(Guid itemId, Guid batchId, MovementKind kind, decimal quantity, string? reason, Guid userId)
    {
        if (quantity <= 0) throw new ArgumentException("Quantity must be positive.", nameof(quantity));
        if (kind == MovementKind.WriteOff && string.IsNullOrWhiteSpace(reason)) throw new ArgumentException("A write-off needs a reason.", nameof(reason));
        return new StockMovement { ItemId = itemId, BatchId = batchId, Kind = kind, Quantity = quantity, Reason = string.IsNullOrWhiteSpace(reason) ? null : reason.Trim(), UserId = userId };
    }
}
