namespace Tabassum.Contracts;

public sealed record MonthRevenueDto(string Month, decimal Billed, decimal Collected);
public sealed record DentistLoadDto(Guid DentistId, string Name, int Completed, int Scheduled, int Cancelled);
public sealed record StatusCountDto(string Status, int Count);
public sealed record AnalyticsOverviewDto(
    string Currency, IReadOnlyList<MonthRevenueDto> Revenue, decimal OutstandingDebt, int OpenInvoices,
    IReadOnlyList<StatusCountDto> AppointmentsByStatus, IReadOnlyList<DentistLoadDto> DentistLoad, IReadOnlyList<int> Weekday);
