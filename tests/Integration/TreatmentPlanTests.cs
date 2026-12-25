using System.Net;
using System.Text.Json;

namespace Tabassum.IntegrationTests;

[Collection("api")]
public class TreatmentPlanTests(TabassumFactory f)
{
    private static async Task<(ApiClient Dentist, Guid Patient, ApiClient Owner)> SetupAsync(TabassumFactory f)
    {
        var (owner, _) = await Seed.RegisterOwnerAsync(f);
        var patient = await Seed.CreatePatientAsync(owner);
        var (_, email) = await Seed.CreateUserAsync(owner, "Dentist");
        var dentist = f.NewClient();
        Assert.Equal(HttpStatusCode.OK, (await dentist.LoginAsync(email, Seed.Password)).StatusCode);
        return (dentist, patient, owner);
    }

    [Fact]
    public async Task Plan_requires_consent_and_freezes_items_after_acceptance()
    {
        var (d, p, _) = await SetupAsync(f);
        var url = $"/api/patients/{p}/plans";
        var plan = await d.ReadAsync<JsonElement>(await d.PostAsync(url, new { title = "Restoration of 36" }));
        var id = plan.GetProperty("id").GetGuid();

        Assert.Equal(HttpStatusCode.Conflict, (await d.PostAsync($"{url}/{id}/propose")).StatusCode); // no items yet
        Assert.Equal(HttpStatusCode.BadRequest, (await d.PostAsync($"{url}/{id}/items", new { description = "Filling", tooth = 99, price = 100m })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await d.PostAsync($"{url}/{id}/items", new { description = "Filling", tooth = 36, price = -1m })).StatusCode);
        await d.ReadAsync<JsonElement>(await d.PostAsync($"{url}/{id}/items", new { description = "Filling", tooth = 36, price = 100.50m }));
        var withTwo = await d.ReadAsync<JsonElement>(await d.PostAsync($"{url}/{id}/items", new { description = "Polishing", tooth = 36, price = 20m }));
        Assert.Equal(120.50m, withTwo.GetProperty("total").GetDecimal());

        Assert.Equal(HttpStatusCode.Conflict, (await d.PostAsync($"{url}/{id}/accept", new { consentGivenBy = "Patient" })).StatusCode); // not proposed yet
        Assert.Equal(HttpStatusCode.OK, (await d.PostAsync($"{url}/{id}/propose")).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await d.PostAsync($"{url}/{id}/items", new { description = "More", tooth = 36, price = 1m })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await d.PostAsync($"{url}/{id}/accept", new { consentGivenBy = "" })).StatusCode);
        var accepted = await d.ReadAsync<JsonElement>(await d.PostAsync($"{url}/{id}/accept", new { consentGivenBy = "Patient Ivanov" }));
        Assert.Equal("Accepted", accepted.GetProperty("status").GetString());
        Assert.Equal("Patient Ivanov", accepted.GetProperty("consentGivenBy").GetString());

        var itemIds = accepted.GetProperty("items").EnumerateArray().Select(i => i.GetProperty("id").GetGuid()).ToList();
        Assert.Equal(HttpStatusCode.Conflict, (await d.SendAsync(HttpMethod.Delete, $"{url}/{id}/items/{itemIds[0]}")).StatusCode); // frozen
        Assert.Equal(HttpStatusCode.OK, (await d.PostAsync($"{url}/{id}/items/{itemIds[0]}/complete")).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await d.PostAsync($"{url}/{id}/items/{itemIds[0]}/complete")).StatusCode);
        var done = await d.ReadAsync<JsonElement>(await d.PostAsync($"{url}/{id}/items/{itemIds[1]}/complete"));
        Assert.Equal("Completed", done.GetProperty("status").GetString());
    }

    [Fact]
    public async Task Decline_needs_reason_and_plan_is_tenant_isolated_and_clinical_only()
    {
        var (d, p, owner) = await SetupAsync(f);
        var url = $"/api/patients/{p}/plans";
        var id = (await d.ReadAsync<JsonElement>(await d.PostAsync(url, new { title = "Plan" }))).GetProperty("id").GetGuid();
        await d.PostAsync($"{url}/{id}/items", new { description = "Cleaning", price = 10m });
        await d.PostAsync($"{url}/{id}/propose");
        Assert.Equal(HttpStatusCode.BadRequest, (await d.PostAsync($"{url}/{id}/decline", new { reason = "" })).StatusCode);
        var declined = await d.ReadAsync<JsonElement>(await d.PostAsync($"{url}/{id}/decline", new { reason = "Too expensive" }));
        Assert.Equal("Declined", declined.GetProperty("status").GetString());

        var (_, adminEmail) = await Seed.CreateUserAsync(owner, "Administrator");
        var admin = f.NewClient(); await admin.LoginAsync(adminEmail, Seed.Password);
        Assert.Equal(HttpStatusCode.Forbidden, (await admin.GetAsync(url)).StatusCode); // Administrator has no clinical access
        var (other, _, _) = await SetupAsync(f);
        Assert.Equal(HttpStatusCode.NotFound, (await other.GetAsync(url)).StatusCode);
    }
}
