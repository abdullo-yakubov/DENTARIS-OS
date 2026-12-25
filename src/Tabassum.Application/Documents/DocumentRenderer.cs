using System.Globalization;
using System.Text.RegularExpressions;

namespace Tabassum.Application.Documents;

public sealed record PlanLine(string Description, int? Tooth, decimal Price);

/// <summary>Everything a form may be filled with. Null or blank means "not known" and leaves a line to fill in by hand.</summary>
public sealed record DocumentValues(DateOnly Today, string Currency)
{
    public string? ClinicName { get; init; }
    public string? PatientName { get; init; }
    public DateOnly? BirthDate { get; init; }
    public string? Phone { get; init; }
    public string? Address { get; init; }
    public long? CardNumber { get; init; }
    public string? DentistName { get; init; }
    public IReadOnlyList<PlanLine>? PlanItems { get; init; }
}

public sealed record Placeholder(string Key, bool NeedsClinical);

/// <summary>Fills plain-text forms. One pass: inserted values are never scanned again, so data cannot smuggle in placeholders.</summary>
public static partial class DocumentRenderer
{
    public const string Blank = "____________";

    public static readonly IReadOnlyList<Placeholder> Placeholders =
    [
        new("clinic_name", false), new("patient_name", false), new("birth_date", false), new("phone", false), new("address", false),
        new("card_number", false), new("today", false), new("dentist_name", false), new("currency", false),
        new("plan_items", true), new("plan_total", true),
    ];

    private static readonly string[] MonthsRu = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
    private static readonly string[] MonthsTg = ["январи", "феврали", "марти", "апрели", "майи", "июни", "июли", "августи", "сентябри", "октябри", "ноябри", "декабри"];
    private static readonly string[] MonthsEn = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

    [GeneratedRegex(@"\{\{([^{}]*)\}\}")]
    private static partial Regex Token();

    /// <summary>Whether a form text asks for clinical data, filled in or left as a blank line.</summary>
    public static bool NeedsClinical(string template) =>
        Token().Matches(template).Any(m => Placeholders.Any(p => p.NeedsClinical && p.Key == m.Groups[1].Value.Trim()));

    public static string Render(string template, string language, DocumentValues values) =>
        Token().Replace(template, m => Value(m.Groups[1].Value.Trim(), language, values) is { Length: > 0 } v ? v : Blank);

    // Month names are spelled out here so the result does not depend on the ICU data of the server.
    public static string FormatDate(DateOnly date, string language) => language switch
    {
        "ru" => $"{date.Day} {MonthsRu[date.Month - 1]} {date.Year} г.",
        "tg" => $"{date.Day} {MonthsTg[date.Month - 1]} соли {date.Year}",
        _ => $"{date.Day} {MonthsEn[date.Month - 1]} {date.Year}",
    };

    public static string FormatMoney(decimal amount, string language)
    {
        var format = (NumberFormatInfo)NumberFormatInfo.InvariantInfo.Clone();
        if (language != "en") { format.NumberGroupSeparator = "\u00A0"; format.NumberDecimalSeparator = ","; }
        return amount.ToString("N2", format);
    }

    private static string? Value(string key, string language, DocumentValues v) => key switch
    {
        "clinic_name" => Line(v.ClinicName),
        "patient_name" => Line(v.PatientName),
        "birth_date" => v.BirthDate is { } b ? FormatDate(b, language) : null,
        "phone" => Line(v.Phone),
        "address" => Line(v.Address),
        "card_number" => v.CardNumber is > 0 ? v.CardNumber.Value.ToString(CultureInfo.InvariantCulture) : null,
        "today" => FormatDate(v.Today, language),
        "dentist_name" => Line(v.DentistName),
        "currency" => Line(v.Currency),
        "plan_items" => v.PlanItems is { Count: > 0 } items ? string.Join('\n', items.Select((i, n) => Item(n + 1, i, language, v.Currency))) : null,
        "plan_total" => v.PlanItems is { Count: > 0 } lines ? FormatMoney(lines.Sum(i => i.Price), language) : null,
        _ => null,
    };

    private static string Item(int number, PlanLine item, string language, string currency)
    {
        var tooth = item.Tooth is { } t ? $" ({(language switch { "ru" => "зуб", "tg" => "дандон", _ => "tooth" })} {t})" : "";
        return $"{number}. {Line(item.Description)}{tooth} — {FormatMoney(item.Price, language)} {currency}";
    }

    /// <summary>Data is inserted as a single line: a line break in a name or address must not add text to the form.</summary>
    private static string? Line(string? value) =>
        value is null ? null : string.Join(' ', value.Split(['\r', '\n', '\t', '\u2028', '\u2029'], StringSplitOptions.RemoveEmptyEntries)).Trim();
}
