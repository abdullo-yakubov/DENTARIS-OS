using System.Net;
using System.Text.Json;

namespace Dentalis.IntegrationTests;

[Collection("api")]
public class SpecialtyTests(DentalisFactory f)
{
    private sealed record Ctx(ApiClient Owner, ApiClient Dentist, Guid Patient)
    {
        public string Base => $"/api/patients/{Patient}/specialty";
    }

    private async Task<Ctx> SetupAsync()
    {
        var (owner, _) = await Seed.RegisterOwnerAsync(f);
        var patient = await Seed.CreatePatientAsync(owner);
        return new Ctx(owner, await UserAsync(owner, "Dentist"), patient);
    }

    private async Task<ApiClient> UserAsync(ApiClient owner, string role)
    {
        var (_, email) = await Seed.CreateUserAsync(owner, role);
        var client = f.NewClient();
        Assert.Equal(HttpStatusCode.OK, (await client.LoginAsync(email, Seed.Password)).StatusCode);
        return client;
    }

    private static object Exam(int depth, string date = "2026-01-10") => new
    {
        examDate = date,
        teeth = new[]
        {
            new
            {
                tooth = 16, missing = false, implant = false,
                sites = Enumerable.Range(0, 6).Select(_ => new { depth, recession = 1, bleeding = true, plaque = false, suppuration = false }).ToArray(),
            },
        },
    };

    private static object Endo() => new
    {
        tooth = 36, pulp = new[] { "cold_none" }, periapical = Array.Empty<string>(), completed = false,
        canals = new[] { new { name = "MB", workingLength = 20.5, masterFile = 25, status = "shaped" } },
        sessions = Array.Empty<object>(),
    };

    private static object Implant() => new { data = new { tooth = 46, system = "Test system" }, plannedOn = "2026-01-05" };

    private static object Ortho() => new { angleRight = "I", angleLeft = "I", appliance = "Braces" };

    private static Guid Id(JsonElement dto) => dto.GetProperty("meta").GetProperty("id").GetGuid();
    private static uint Version(JsonElement dto) => dto.GetProperty("meta").GetProperty("version").GetUInt32();

    private static async Task<JsonElement> PostAsync(ApiClient c, string url, object body) =>
        await c.ReadAsync<JsonElement>(await c.PostAsync(url, body));

    [Fact]
    public async Task Finalized_exam_is_immutable_corrections_are_new_revisions_and_exams_are_compared()
    {
        var x = await SetupAsync();
        var first = await PostAsync(x.Dentist, $"{x.Base}/perio", Exam(5));
        var url = $"{x.Base}/perio/{Id(first)}";
        var locked = await PostAsync(x.Dentist, $"{url}/finalize", new { version = Version(first) });
        Assert.Equal("Finalized", locked.GetProperty("meta").GetProperty("state").GetString());
        Assert.Equal(6.0m, locked.GetProperty("totals").GetProperty("meanAttachmentLevel").GetDecimal());

        Assert.Equal(HttpStatusCode.Conflict, (await x.Dentist.PutAsync(url, new { data = Exam(2), version = Version(locked) })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await x.Dentist.PostAsync($"{url}/correction", new { reason = "" })).StatusCode);

        var second = await PostAsync(x.Dentist, $"{x.Base}/perio", Exam(3, "2026-02-10"));
        var comparison = second.GetProperty("comparison");
        Assert.Equal(Id(first), comparison.GetProperty("previousExamId").GetGuid());
        Assert.Equal(6, comparison.GetProperty("improvedSites").GetInt32());
        Assert.Equal(0, comparison.GetProperty("worsenedSites").GetInt32());

        var correction = await PostAsync(x.Dentist, $"{url}/correction", new { reason = "Wrong depth" });
        Assert.Equal(2, correction.GetProperty("meta").GetProperty("revision").GetInt32());
        Assert.Equal(Id(first), correction.GetProperty("meta").GetProperty("previousVersionId").GetGuid());
        Assert.Equal(HttpStatusCode.Conflict, (await x.Dentist.PostAsync($"{url}/correction", new { reason = "Again" })).StatusCode);

        var original = await x.Dentist.ReadAsync<JsonElement>(await x.Dentist.GetAsync(url));
        Assert.Equal(5, original.GetProperty("teeth")[0].GetProperty("sites")[0].GetProperty("depth").GetInt32());
    }

    [Fact]
    public async Task Stale_version_is_refused()
    {
        var x = await SetupAsync();
        var exam = await PostAsync(x.Dentist, $"{x.Base}/perio", Exam(3));
        var url = $"{x.Base}/perio/{Id(exam)}";
        await x.Dentist.ReadAsync<JsonElement>(await x.Dentist.PutAsync(url, new { data = Exam(4), version = Version(exam) }));
        Assert.Equal(HttpStatusCode.Conflict, (await x.Dentist.PutAsync(url, new { data = Exam(5), version = Version(exam) })).StatusCode);
    }

    [Fact]
    public async Task Implant_stages_and_ortho_visits_are_appended_and_validated()
    {
        var x = await SetupAsync();
        var implant = await PostAsync(x.Dentist, $"{x.Base}/implants", Implant());
        var events = $"{x.Base}/implants/{Id(implant)}/events";
        Assert.Equal(HttpStatusCode.Conflict, (await x.Dentist.PostAsync($"{x.Base}/implants", Implant())).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await x.Dentist.PostAsync(events, new { stage = "restored", date = "2026-01-06" })).StatusCode);
        await PostAsync(x.Dentist, events, new { stage = "placed", date = "2026-01-06" });
        var after = await PostAsync(x.Dentist, events, new { isq = 70, date = "2026-01-07" });
        Assert.Equal("placed", after.GetProperty("stage").GetString());
        Assert.Equal("2026-01-06", after.GetProperty("placementDate").GetString());
        Assert.Equal(3, after.GetProperty("events").GetArrayLength());

        var ortho = await PostAsync(x.Dentist, $"{x.Base}/ortho", Ortho());
        var visited = await PostAsync(x.Dentist, $"{x.Base}/ortho/{Id(ortho)}/visits", new { date = "2026-01-08", upperWire = "0.014 NiTi" });
        Assert.Equal(1, visited.GetProperty("visits").GetArrayLength());
    }

    [Fact]
    public async Task Every_chart_is_isolated_between_organizations()
    {
        var x = await SetupAsync();
        var perio = await PostAsync(x.Dentist, $"{x.Base}/perio", Exam(3));
        var endo = await PostAsync(x.Dentist, $"{x.Base}/endo", Endo());
        var implant = await PostAsync(x.Dentist, $"{x.Base}/implants", Implant());
        var ortho = await PostAsync(x.Dentist, $"{x.Base}/ortho", Ortho());
        await PostAsync(x.Dentist, $"{x.Base}/ortho/{Id(ortho)}/visits", new { date = "2026-01-08", notes = "Visit" });

        var other = await SetupAsync();
        foreach (var chart in new[] { "perio", "endo", "implants", "ortho" })
            Assert.Equal(HttpStatusCode.NotFound, (await other.Dentist.GetAsync($"{x.Base}/{chart}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await other.Dentist.GetAsync($"{x.Base}/perio/{Id(perio)}")).StatusCode);

        // A foreign record id under the caller's own patient must not resolve either.
        Assert.Equal(HttpStatusCode.NotFound, (await other.Dentist.GetAsync($"{other.Base}/perio/{Id(perio)}")).StatusCode);
        foreach (var url in new[] { $"endo/{Id(endo)}", $"implants/{Id(implant)}", $"ortho/{Id(ortho)}" })
            Assert.Equal(HttpStatusCode.NotFound, (await other.Dentist.PostAsync($"{other.Base}/{url}/finalize", new { version = 0 })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await other.Dentist.PostAsync($"{other.Base}/implants/{Id(implant)}/events", new { stage = "placed", date = "2026-01-06" })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await other.Dentist.PostAsync($"{other.Base}/ortho/{Id(ortho)}/visits", new { date = "2026-01-08", notes = "x" })).StatusCode);
        foreach (var chart in new[] { "perio", "endo", "implants", "ortho" })
            Assert.Equal(0, (await other.Dentist.ReadAsync<JsonElement>(await other.Dentist.GetAsync($"{other.Base}/{chart}"))).GetArrayLength());
    }

    [Theory]
    [InlineData("Administrator")]
    [InlineData("Receptionist")]
    public async Task Charts_need_clinical_permissions(string role)
    {
        var x = await SetupAsync();
        var client = await UserAsync(x.Owner, role);
        foreach (var chart in new[] { "perio", "endo", "implants", "ortho" })
            Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync($"{x.Base}/{chart}")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsync($"{x.Base}/perio", Exam(3))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsync($"{x.Base}/endo", Endo())).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsync($"{x.Base}/implants", Implant())).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsync($"{x.Base}/ortho", Ortho())).StatusCode);
    }

    [Fact]
    public async Task Archived_patient_accepts_no_writes()
    {
        var x = await SetupAsync();
        Assert.True((await x.Owner.PostAsync($"/api/patients/{x.Patient}/archive")).IsSuccessStatusCode);
        foreach (var (chart, body) in new[] { ("perio", Exam(3)), ("endo", Endo()), ("implants", Implant()), ("ortho", Ortho()) })
            Assert.Equal(HttpStatusCode.Conflict, (await x.Dentist.PostAsync($"{x.Base}/{chart}", body)).StatusCode);
    }
}
