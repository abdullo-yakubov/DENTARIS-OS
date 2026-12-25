namespace Tabassum.Contracts;

public sealed record StockItemInput(string Name, string Unit, decimal MinLevel);
public sealed record StockItemDto(Guid Id, string Name, string Unit, decimal MinLevel, decimal OnHand, decimal ExpiredQuantity, DateOnly? NextExpiry, bool Low);
public sealed record ReceiveStockRequest(string BatchNumber, DateOnly? ExpiresOn, decimal Quantity, decimal UnitCost);
public sealed record IssueStockRequest(decimal Quantity, string? Reason);
public sealed record WriteOffRequest(decimal? Quantity, string Reason);
public sealed record StockBatchDto(Guid Id, string BatchNumber, DateOnly? ExpiresOn, decimal Received, decimal Remaining, decimal UnitCost, bool Expired);
public sealed record StockMovementDto(Guid Id, Guid BatchId, string BatchNumber, string Kind, decimal Quantity, string? Reason, Guid UserId, DateTimeOffset At);
