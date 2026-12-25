using Dentalis.Domain.Security;

namespace Dentalis.Application.Reports;

/// <param name="Filters">Names of the filters the report understands: asOf, period, groupBy, months.</param>
public sealed record ReportDefinition(string Key, string Group, string Permission, IReadOnlyList<string> Filters);

/// <summary>The single list of reports: routes, permissions and the catalogue are all derived from it.</summary>
public static class ReportCatalog
{
    public const string Debts = "debts", Receipts = "receipts", Revenue = "revenue", Patients = "patients",
        Schedule = "schedule", Funnel = "funnel", Stock = "stock";

    public static IReadOnlyList<ReportDefinition> All { get; } =
    [
        new(Debts, "finance", Permissions.FinanceRead, ["asOf"]),
        new(Receipts, "finance", Permissions.FinanceRead, ["period", "groupBy"]),
        new(Revenue, "finance", Permissions.FinanceRead, ["period"]),
        new(Patients, "patients", Permissions.PatientsRead, ["period", "months"]),
        new(Schedule, "operations", Permissions.AppointmentsRead, ["period"]),
        new(Funnel, "clinical", Permissions.ClinicalRead, ["period"]),
        new(Stock, "operations", Permissions.InventoryRead, []),
    ];

    public static ReportDefinition Find(string key) => All.FirstOrDefault(r => r.Key == key) ?? throw new NotFoundException();
}
