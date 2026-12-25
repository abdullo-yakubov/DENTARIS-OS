using Dentalis.Application.Export;
using Dentalis.Contracts;

namespace Dentalis.Application.Reports;

/// <summary>Renders the same report that the screen shows: a summary sheet and one sheet per table.</summary>
public static class ReportWorkbook
{
    public static byte[] Render(ReportDto report, string lang)
    {
        string L(string key) => ReportLabels.Get(key, lang);
        var summary = new List<object?[]> { new object?[] { new XlsxHeader(report.Title) } };
        if (report.From is { } from && report.To is { } to) summary.Add([L("xlsx.period"), from, to]);
        if (report.AsOf is { } asOf) summary.Add([L("xlsx.asOf"), asOf]);
        summary.Add([L("xlsx.generated"), report.GeneratedAt]);
        summary.Add([L("xlsx.currency"), report.Currency]);
        summary.Add([]);
        summary.AddRange(report.Kpis.Select(k => new object?[] { k.Label, Cell(k.Value, k.Type), k.Previous is { } p ? Cell(p, k.Type) : null }));

        var writer = new XlsxWriter().AddSheet(L("xlsx.summary"), summary);
        foreach (var table in report.Tables)
        {
            var rows = new List<object?[]> { table.Columns.Select(c => (object?)new XlsxHeader(c.Label)).ToArray() };
            rows.AddRange(table.Rows.Select(r => Typed(r, table.Columns)));
            if (table.Totals is { } totals) rows.Add(Typed(totals, table.Columns));
            if (table.Truncated) rows.Add([$"{L("xlsx.truncated")} {table.Rows.Count} / {table.TotalRows}"]);
            writer.AddSheet(table.Title, rows);
        }
        return writer.ToArray();
    }

    private static object?[] Typed(object?[] row, IReadOnlyList<ReportColumnDto> columns) =>
        row.Select((v, i) => Cell(v, columns[i].Type)).ToArray();

    private static object? Cell(object? value, string type) => value is decimal d && type == "money" ? new XlsxMoney(d) : value;
}
