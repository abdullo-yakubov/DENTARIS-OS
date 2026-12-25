namespace Dentalis.Contracts;

/// <summary>Filters shared by all reports. Dates are clinic-local calendar days and are inclusive.</summary>
public sealed record ReportParams(DateOnly? From, DateOnly? To, DateOnly? AsOf, string? GroupBy, int? Months, string? Lang);

public sealed record ReportCatalogItemDto(string Key, string Group, IReadOnlyList<string> Filters);

/// <param name="Type">text | int | decimal | money | percent | date | heat.</param>
public sealed record ReportColumnDto(string Key, string Label, string Type);

/// <summary>One table of a report. <paramref name="Truncated"/> means only <c>Rows.Count</c> of <paramref name="TotalRows"/> are included; totals always cover all.</summary>
public sealed record ReportTableDto(string Key, string Title, IReadOnlyList<ReportColumnDto> Columns, IReadOnlyList<object?[]> Rows,
    object?[]? Totals, bool Truncated, int TotalRows);

public sealed record ReportKpiDto(string Key, string Label, decimal Value, string Type, decimal? Previous, decimal? ChangePercent);

public sealed record ReportChartDto(string Title, IReadOnlyList<string> Labels, IReadOnlyList<decimal> Values);

public sealed record ReportDto(string Key, string Title, string Currency, DateOnly? From, DateOnly? To, DateOnly? AsOf,
    DateOnly? PreviousFrom, DateOnly? PreviousTo, DateTimeOffset GeneratedAt,
    IReadOnlyList<ReportKpiDto> Kpis, ReportChartDto? Chart, IReadOnlyList<ReportTableDto> Tables);
