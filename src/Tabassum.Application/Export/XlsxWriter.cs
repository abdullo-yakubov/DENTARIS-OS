using System.Globalization;
using System.IO.Compression;
using System.Security;
using System.Text;

namespace Tabassum.Application.Export;

/// <summary>A decimal shown with two places and thousands separators.</summary>
public readonly record struct XlsxMoney(decimal Value);
/// <summary>A bold column or sheet heading.</summary>
public readonly record struct XlsxHeader(string Value);

/// <summary>
/// Dependency-free minimal .xlsx writer. Strings are inline text, never formulas, so cell content cannot execute;
/// text that looks like a formula also gets the quote prefix, so it stays text when edited in a spreadsheet.
/// </summary>
public sealed class XlsxWriter
{
    private readonly List<(string Name, List<object?[]> Rows)> _sheets = [];

    public XlsxWriter AddSheet(string name, IEnumerable<object?[]> rows)
    {
        var safe = new string(name.Where(c => !"[]:*?/\\".Contains(c)).ToArray());
        _sheets.Add((safe.Length == 0 ? $"Sheet{_sheets.Count + 1}" : safe[..Math.Min(31, safe.Length)], rows.ToList()));
        return this;
    }

    public byte[] ToArray()
    {
        if (_sheets.Count == 0) throw new InvalidOperationException("A workbook needs at least one sheet.");
        using var ms = new MemoryStream();
        using (var zip = new ZipArchive(ms, ZipArchiveMode.Create, true))
        {
            Add(zip, "[Content_Types].xml", "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\"><Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/><Default Extension=\"xml\" ContentType=\"application/xml\"/><Override PartName=\"/xl/workbook.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml\"/><Override PartName=\"/xl/styles.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml\"/>"
                + string.Concat(_sheets.Select((_, i) => $"<Override PartName=\"/xl/worksheets/sheet{i + 1}.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml\"/>")) + "</Types>");
            Add(zip, "_rels/.rels", "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\"><Relationship Id=\"rId1\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument\" Target=\"xl/workbook.xml\"/></Relationships>");
            Add(zip, "xl/workbook.xml", "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><workbook xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\" xmlns:r=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships\"><sheets>"
                + string.Concat(_sheets.Select((s, i) => $"<sheet name=\"{Esc(s.Name)}\" sheetId=\"{i + 1}\" r:id=\"rId{i + 1}\"/>")) + "</sheets></workbook>");
            Add(zip, "xl/_rels/workbook.xml.rels", "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\">"
                + string.Concat(_sheets.Select((_, i) => $"<Relationship Id=\"rId{i + 1}\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet\" Target=\"worksheets/sheet{i + 1}.xml\"/>"))
                + $"<Relationship Id=\"rId{_sheets.Count + 1}\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles\" Target=\"styles.xml\"/></Relationships>");
            Add(zip, "xl/styles.xml", Styles);
            for (var i = 0; i < _sheets.Count; i++) Add(zip, $"xl/worksheets/sheet{i + 1}.xml", SheetXml(_sheets[i].Rows));
        }
        return ms.ToArray();
    }

    // cellXfs: 0 general, 1 money, 2 date, 3 bold, 4 quoted text.
    private const string Styles = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><styleSheet xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\">"
        + "<fonts count=\"2\"><font><sz val=\"11\"/><name val=\"Calibri\"/></font><font><b/><sz val=\"11\"/><name val=\"Calibri\"/></font></fonts>"
        + "<fills count=\"2\"><fill><patternFill patternType=\"none\"/></fill><fill><patternFill patternType=\"gray125\"/></fill></fills>"
        + "<borders count=\"1\"><border><left/><right/><top/><bottom/><diagonal/></border></borders>"
        + "<cellStyleXfs count=\"1\"><xf numFmtId=\"0\" fontId=\"0\" fillId=\"0\" borderId=\"0\"/></cellStyleXfs>"
        + "<cellXfs count=\"5\"><xf numFmtId=\"0\" fontId=\"0\" fillId=\"0\" borderId=\"0\" xfId=\"0\"/>"
        + "<xf numFmtId=\"4\" fontId=\"0\" fillId=\"0\" borderId=\"0\" xfId=\"0\" applyNumberFormat=\"1\"/>"
        + "<xf numFmtId=\"14\" fontId=\"0\" fillId=\"0\" borderId=\"0\" xfId=\"0\" applyNumberFormat=\"1\"/>"
        + "<xf numFmtId=\"0\" fontId=\"1\" fillId=\"0\" borderId=\"0\" xfId=\"0\" applyFont=\"1\"/>"
        + "<xf numFmtId=\"0\" fontId=\"0\" fillId=\"0\" borderId=\"0\" xfId=\"0\" quotePrefix=\"1\"/></cellXfs></styleSheet>";

    private static string SheetXml(List<object?[]> rows)
    {
        var sb = new StringBuilder("<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><worksheet xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\"><sheetData>");
        for (var r = 0; r < rows.Count; r++)
        {
            sb.Append($"<row r=\"{r + 1}\">");
            for (var c = 0; c < rows[r].Length; c++)
            {
                var cell = $"{ColName(c)}{r + 1}";
                switch (rows[r][c])
                {
                    case null: break;
                    case decimal or int or long or double or float:
                        sb.Append($"<c r=\"{cell}\"><v>{Convert.ToString(rows[r][c], CultureInfo.InvariantCulture)}</v></c>"); break;
                    case XlsxMoney m:
                        sb.Append($"<c r=\"{cell}\" s=\"1\"><v>{m.Value.ToString(CultureInfo.InvariantCulture)}</v></c>"); break;
                    case DateOnly day:
                        // Excel serial day number; exact for any date after February 1900.
                        sb.Append($"<c r=\"{cell}\" s=\"2\"><v>{(day.DayNumber - new DateOnly(1899, 12, 30).DayNumber).ToString(CultureInfo.InvariantCulture)}</v></c>"); break;
                    case XlsxHeader h:
                        sb.Append($"<c r=\"{cell}\" s=\"3\" t=\"inlineStr\"><is><t xml:space=\"preserve\">{Esc(h.Value)}</t></is></c>"); break;
                    case DateTimeOffset d:
                        sb.Append($"<c r=\"{cell}\" t=\"inlineStr\"><is><t>{d.UtcDateTime.ToString("yyyy-MM-dd HH:mm", CultureInfo.InvariantCulture)} UTC</t></is></c>"); break;
                    default:
                        var text = Convert.ToString(rows[r][c], CultureInfo.InvariantCulture) ?? "";
                        var style = text.Length > 0 && text[0] is '=' or '+' or '-' or '@' or '\t' or '\r' ? " s=\"4\"" : "";
                        sb.Append($"<c r=\"{cell}\"{style} t=\"inlineStr\"><is><t xml:space=\"preserve\">{Esc(text)}</t></is></c>"); break;
                }
            }
            sb.Append("</row>");
        }
        return sb.Append("</sheetData></worksheet>").ToString();
    }

    private static string ColName(int i) { var s = ""; for (i++; i > 0; i = (i - 1) / 26) s = (char)('A' + (i - 1) % 26) + s; return s; }

    // XML 1.0 forbids most control characters; strip them so a hostile description cannot corrupt the file.
    private static string Esc(string v) => SecurityElement.Escape(new string(v.Where(ch => ch is '\t' or '\n' or '\r' || ch >= ' ').ToArray())) ?? "";

    private static void Add(ZipArchive zip, string path, string xml)
    {
        using var w = new StreamWriter(zip.CreateEntry(path, CompressionLevel.Optimal).Open(), new UTF8Encoding(false));
        w.Write(xml);
    }
}
