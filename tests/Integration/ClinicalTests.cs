using System.Net;
using System.Text.Json;

namespace Tabassum.IntegrationTests;

[Collection("api")]
public class ClinicalTests(TabassumFactory f)
{
    private static async Task<(ApiClient Dentist, Guid Patient)> DentistWithPatientAsync(TabassumFactory f)
    {
        var (owner, _) = await Seed.RegisterOwnerAsync(f);
        var patient = await Seed.CreatePatientAsync(owner);
        var (_, email) = await Seed.CreateUserAsync(owner, "Dentist");
        var dentist = f.NewClient();
        Assert.Equal(HttpStatusCode.OK, (await dentist.LoginAsync(email, Seed.Password)).StatusCode);
        return (dentist, patient);
    }

    [Fact]
    public async Task Approved_record_is_never_overwritten_and_amendments_append_versions()
    {
        var (d, p) = await DentistWithPatientAsync(f);
        var created = await d.ReadAsync<JsonElement>(await d.PostAsync($"/api/patients/{p}/records", new { type = "Examination", title = "Initial exam", content = "v1 content" }));
        var id = created.GetProperty("id").GetGuid();
        var url = $"/api/patients/{p}/records/{id}";

        // draft is editable in place
        await d.ReadAsync<JsonElement>(await d.PutAsync(url, new { title = "Initial exam", content = "v1 edited" }));
        // empty approve is rejected only when empty; this one is fine
        var approved = await d.ReadAsync<JsonElement>(await d.PostAsync($"{url}/approve"));
        Assert.Equal("Approved", approved.GetProperty("status").GetString());

        // approved content cannot be edited in place
        Assert.Equal(HttpStatusCode.Conflict, (await d.PutAsync(url, new { title = "x", content = "overwrite" })).StatusCode);
        // amendment requires a reason
        Assert.Equal(HttpStatusCode.BadRequest, (await d.PostAsync($"{url}/amend", new { title = "t", content = "c", reason = "" })).StatusCode);

        var amended = await d.ReadAsync<JsonElement>(await d.PostAsync($"{url}/amend", new { title = "Initial exam", content = "v2 corrected", reason = "Typo in tooth number" }));
        Assert.Equal("Amended", amended.GetProperty("status").GetString());
        var versions = amended.GetProperty("versions").EnumerateArray().ToList();
        Assert.Equal(2, versions.Count);
        Assert.Equal("v1 edited", versions[0].GetProperty("content").GetString()); // the original approved text survives
        Assert.Equal("Typo in tooth number", versions[1].GetProperty("reason").GetString());

        // archive keeps history
        Assert.Equal(HttpStatusCode.NoContent, (await d.PostAsync($"{url}/archive", new { reason = "Entered for wrong patient" })).StatusCode);
        var archived = await d.ReadAsync<JsonElement>(await d.GetAsync(url));
        Assert.Equal("Archived", archived.GetProperty("status").GetString());
        Assert.Equal(2, archived.GetProperty("versions").GetArrayLength());
    }

    [Fact]
    public async Task Administrator_has_no_clinical_access_and_receptionist_neither()
    {
        var (owner, _) = await Seed.RegisterOwnerAsync(f);
        var patient = await Seed.CreatePatientAsync(owner);
        foreach (var role in new[] { "Administrator", "Receptionist" })
        {
            var (_, email) = await Seed.CreateUserAsync(owner, role);
            var c = f.NewClient();
            Assert.Equal(HttpStatusCode.OK, (await c.LoginAsync(email, Seed.Password)).StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden, (await c.GetAsync($"/api/patients/{patient}/records")).StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden, (await c.GetAsync($"/api/patients/{patient}/chart")).StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden, (await c.PostAsync($"/api/patients/{patient}/records", new { type = "Note", title = "t", content = "c" })).StatusCode);
        }
    }

    [Fact]
    public async Task Clinical_data_is_isolated_between_organizations()
    {
        var (a, pa) = await DentistWithPatientAsync(f);
        var (b, _) = await DentistWithPatientAsync(f);
        var rec = await a.ReadAsync<JsonElement>(await a.PostAsync($"/api/patients/{pa}/records", new { type = "Note", title = "Secret", content = "private" }));
        var entry = await a.ReadAsync<JsonElement>(await a.PostAsync($"/api/patients/{pa}/chart", new { tooth = 16, surfaces = "OM", kind = "Finding", code = "caries" }));

        Assert.Equal(HttpStatusCode.NotFound, (await b.GetAsync($"/api/patients/{pa}/records")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await b.GetAsync($"/api/patients/{pa}/records/{rec.GetProperty("id").GetGuid()}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await b.GetAsync($"/api/patients/{pa}/chart")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await b.PostAsync($"/api/patients/{pa}/chart/{entry.GetProperty("id").GetGuid()}/resolve", new { reason = "x" })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await b.PostAsync($"/api/patients/{pa}/chart", new { tooth = 11, kind = "Finding", code = "x" })).StatusCode);
    }

    [Fact]
    public async Task Chart_keeps_five_kinds_separate_and_completing_a_plan_closes_it()
    {
        var (d, p) = await DentistWithPatientAsync(f);
        var chart = $"/api/patients/{p}/chart";

        Assert.Equal(HttpStatusCode.BadRequest, (await d.PostAsync(chart, new { tooth = 19, kind = "Finding", code = "caries" })).StatusCode); // not FDI
        Assert.Equal(HttpStatusCode.BadRequest, (await d.PostAsync(chart, new { tooth = 16, kind = "Bogus", code = "caries" })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await d.PostAsync(chart, new { tooth = 16, surfaces = "Z", kind = "Finding", code = "caries" })).StatusCode);

        await d.ReadAsync<JsonElement>(await d.PostAsync(chart, new { tooth = 16, surfaces = "O", kind = "Finding", code = "caries" }));
        await d.ReadAsync<JsonElement>(await d.PostAsync(chart, new { tooth = 16, surfaces = "O", kind = "Diagnosis", code = "K02.1" }));
        await d.ReadAsync<JsonElement>(await d.PostAsync(chart, new { tooth = 16, kind = "ExistingRestoration", code = "crown" }));
        var plan = await d.ReadAsync<JsonElement>(await d.PostAsync(chart, new { tooth = 16, surfaces = "O", kind = "PlannedProcedure", code = "composite-filling" }));
        var planId = plan.GetProperty("id").GetGuid();

        var active = await d.ReadAsync<JsonElement>(await d.GetAsync(chart));
        Assert.Equal(4, active.GetArrayLength());

        await d.ReadAsync<JsonElement>(await d.PostAsync(chart, new { tooth = 16, surfaces = "O", kind = "CompletedProcedure", code = "composite-filling", sourceEntryId = planId }));
        // the plan is now resolved; the completed procedure is active
        var after = await d.ReadAsync<JsonElement>(await d.GetAsync(chart));
        Assert.DoesNotContain(after.EnumerateArray(), e => e.GetProperty("id").GetGuid() == planId);
        var all = await d.ReadAsync<JsonElement>(await d.GetAsync($"{chart}?includeResolved=true"));
        var resolved = all.EnumerateArray().Single(e => e.GetProperty("id").GetGuid() == planId);
        Assert.False(string.IsNullOrWhiteSpace(resolved.GetProperty("resolutionReason").GetString()));

        // resolving needs a reason and cannot be repeated
        var finding = active.EnumerateArray().First(e => e.GetProperty("kind").GetString() == "Finding").GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.BadRequest, (await d.PostAsync($"{chart}/{finding}/resolve", new { reason = "" })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await d.PostAsync($"{chart}/{finding}/resolve", new { reason = "Treated" })).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await d.PostAsync($"{chart}/{finding}/resolve", new { reason = "again" })).StatusCode);
    }

    [Fact]
    public async Task Health_history_is_append_only_audited_isolated_and_clinical_only()
    {
        var (d, p) = await DentistWithPatientAsync(f);
        var url = $"/api/patients/{p}/health";
        Assert.Equal(HttpStatusCode.BadRequest, (await d.PostAsync(url, new { kind = "Bogus", name = "Latex" })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await d.PostAsync(url, new { kind = "Allergy", name = "" })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await d.PostAsync(url, new { kind = "Allergy", name = "Latex", severity = "Huge" })).StatusCode);

        var latex = await d.ReadAsync<JsonElement>(await d.PostAsync(url, new { kind = "Allergy", name = "Latex", severity = "Severe" }));
        await d.ReadAsync<JsonElement>(await d.PostAsync(url, new { kind = "Condition", name = "Hypertension" }));
        var id = latex.GetProperty("id").GetGuid();
        var list = await d.ReadAsync<JsonElement>(await d.GetAsync(url));
        Assert.Equal(2, list.GetArrayLength());
        Assert.Equal("Latex", list[0].GetProperty("name").GetString()); // most severe first

        Assert.Equal(HttpStatusCode.BadRequest, (await d.PostAsync($"{url}/{id}/resolve", new { reason = "" })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await d.PostAsync($"{url}/{id}/resolve", new { reason = "Retested negative" })).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await d.PostAsync($"{url}/{id}/resolve", new { reason = "again" })).StatusCode);
        Assert.Equal(1, (await d.ReadAsync<JsonElement>(await d.GetAsync(url))).GetArrayLength());
        Assert.Equal(2, (await d.ReadAsync<JsonElement>(await d.GetAsync($"{url}?includeResolved=true"))).GetArrayLength()); // history is kept

        var (other, _) = await DentistWithPatientAsync(f);
        Assert.Equal(HttpStatusCode.NotFound, (await other.GetAsync(url)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await other.PostAsync(url, new { kind = "Allergy", name = "x" })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await other.PostAsync($"{url}/{id}/resolve", new { reason = "x" })).StatusCode);

        var (owner, _) = await Seed.RegisterOwnerAsync(f);
        var pt = await Seed.CreatePatientAsync(owner);
        var (_, adminEmail) = await Seed.CreateUserAsync(owner, "Administrator");
        var admin = f.NewClient();
        Assert.Equal(HttpStatusCode.OK, (await admin.LoginAsync(adminEmail, Seed.Password)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await admin.GetAsync($"/api/patients/{pt}/health")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await admin.PostAsync($"/api/patients/{pt}/health", new { kind = "Allergy", name = "x" })).StatusCode);
    }
}
