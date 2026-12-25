using System.IO.Compression;
using System.Net;
using System.Text.Json;

namespace Tabassum.IntegrationTests;

[Collection("api")]
public class ExportTests(TabassumFactory f)
{
    [Fact]
    public async Task Z_report_xlsx_contains_totals_escapes_content_and_is_tenant_isolated()
    {
        var (o, _) = await Seed.RegisterOwnerAsync(f);
        var shiftId = (await o.ReadAsync<JsonElement>(await o.PostAsync("/api/cash/open", new { openingAmount = 100m }))).GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.Created, (await o.PostAsync("/api/cash/expenses", new { category = "Supplies", amount = 15.50m, method = "Cash", description = "<b>Gloves</b> & \"masks\"" })).StatusCode);
        await o.PostAsync("/api/cash/close", new { countedAmount = 84.50m });

        var res = await o.GetAsync($"/api/cash/shifts/{shiftId}/export.xlsx");
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        Assert.Equal("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", res.Content.Headers.ContentType?.MediaType);
        using var zip = new ZipArchive(new MemoryStream(await res.Content.ReadAsByteArrayAsync()));
        string Read(string p) { using var r = new StreamReader(zip.GetEntry(p)!.Open()); return r.ReadToEnd(); }
        var summary = Read("xl/worksheets/sheet1.xml");
        Assert.Contains("<v>100.00</v>", summary);
        Assert.Contains("<v>84.50</v>", summary);
        var expenses = Read("xl/worksheets/sheet2.xml");
        Assert.Contains("&lt;b&gt;Gloves&lt;/b&gt; &amp; &quot;masks&quot;", expenses);
        Assert.Contains("<v>15.50</v>", expenses);
        Assert.NotNull(System.Xml.Linq.XDocument.Parse(expenses)); // well-formed XML

        Assert.Equal(HttpStatusCode.NotFound, (await o.GetAsync($"/api/cash/shifts/{Guid.NewGuid()}/export.xlsx")).StatusCode);
        var (other, _) = await Seed.RegisterOwnerAsync(f);
        Assert.Equal(HttpStatusCode.NotFound, (await other.GetAsync($"/api/cash/shifts/{shiftId}/export.xlsx")).StatusCode);
    }
}
