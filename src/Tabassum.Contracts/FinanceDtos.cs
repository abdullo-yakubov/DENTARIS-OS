namespace Tabassum.Contracts;

public sealed record InvoiceLineInput(string Description, decimal Quantity, decimal UnitPrice, int? Tooth);
public sealed record CreateInvoiceRequest(Guid PatientId, string? Currency, IReadOnlyList<InvoiceLineInput> Lines);
public sealed record VoidInvoiceRequest(string Reason);
public sealed record RecordPaymentRequest(decimal Amount, string Method, string IdempotencyKey);
public sealed record ReversePaymentRequest(string Reason, string IdempotencyKey);

public sealed record InvoiceLineDto(Guid Id, string Description, decimal Quantity, decimal UnitPrice, int? Tooth, decimal Total);
public sealed record PaymentDto(Guid Id, string Kind, decimal Amount, string Method, Guid? ReversesPaymentId, string? Reason, Guid RecordedById, DateTimeOffset CreatedAt);
public sealed record InvoiceSummaryDto(Guid Id, long Number, Guid PatientId, string Currency, string Status, decimal Total, decimal Paid, decimal Balance, DateTimeOffset CreatedAt);
public sealed record InvoiceDto(Guid Id, long Number, Guid PatientId, string Currency, string Status, decimal Total, decimal Paid, decimal Balance,
    DateTimeOffset CreatedAt, DateTimeOffset? IssuedAt, string? VoidReason,
    IReadOnlyList<InvoiceLineDto> Lines, IReadOnlyList<PaymentDto> Payments);

public sealed record OpenShiftRequest(decimal OpeningAmount);
public sealed record CloseShiftRequest(decimal CountedAmount, string? Note);
public sealed record CashShiftDto(Guid Id, Guid OpenedById, DateTimeOffset OpenedAt, decimal OpeningAmount, DateTimeOffset? ClosedAt, decimal? ExpectedAmount, decimal? CountedAmount, decimal? Difference,
    decimal CashIn, decimal CashOut, string? Note);
public sealed record ExpenseInput(string Category, decimal Amount, string Method, DateTimeOffset? SpentAt, string Description);
public sealed record ExpenseDto(Guid Id, string Category, decimal Amount, string Method, DateTimeOffset SpentAt, string Description, Guid RecordedById, Guid? ShiftId, bool Voided, string? VoidReason);

public sealed record EquipmentInput(string Name, string Kind, string? SerialNumber, DateOnly? NextServiceOn);
public sealed record ServiceRequest(DateOnly DoneOn, DateOnly? NextServiceOn);
public sealed record EquipmentDto(Guid Id, string Name, string Kind, string? SerialNumber, DateOnly? LastServiceOn, DateOnly? NextServiceOn, bool IsActive, bool ServiceDue);
public sealed record SterilizationInput(Guid EquipmentId, string BatchCode, string Program, bool Passed, string? Note);
public sealed record SterilizationDto(Guid Id, Guid EquipmentId, string EquipmentName, string BatchCode, string Program, DateTimeOffset RunAt, Guid OperatorId, bool Passed, string? Note);
public sealed record LabOrderInput(Guid PatientId, string LabName, string WorkType, int? Tooth, DateOnly? SentOn, DateOnly DueOn, decimal? Cost);
public sealed record ReceiveLabRequest(DateOnly? ReceivedOn);
public sealed record LabOrderDto(Guid Id, Guid PatientId, string PatientName, string LabName, string WorkType, int? Tooth, DateOnly SentOn, DateOnly DueOn, decimal? Cost, string Status, DateOnly? ReceivedOn, string? CancelReason, bool Overdue);
