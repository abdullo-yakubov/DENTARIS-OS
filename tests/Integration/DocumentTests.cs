using System.Net;
using System.Text.Json;

namespace Tabassum.IntegrationTests;

[Collection("api")]
public class DocumentTests(TabassumFactory f)
{
    private const string Templates = "/api/document-templates";

    private async Task<ApiClient> LoginAsync(ApiClient owner, string role)
    {
        var (_, email) = await Seed.CreateUserAsync(owner, role);
        var client = f.NewClient();
        Assert.Equal(HttpStatusCode.OK, (await client.LoginAsync(email, Seed.Password)).StatusCode);
        return client;
    }

    private static async Task<Guid> CreateTemplateAsync(ApiClient c, string body = "Patient: {{patient_name}}\n{{plan_items}}", string kind = "Consent")
    {
        var created = await c.ReadAsync<JsonElement>(await c.PostAsync(Templates, new { kind, title = "Consent form", body, language = "en" }));
        return created.GetProperty("id").GetGuid();
    }

    private static Task<HttpResponseMessage> ApproveAsync(ApiClient c, Guid template) => c.PostAsync($"{Templates}/{template}/approve");

    private static Task<HttpResponseMessage> IssueAsync(ApiClient c, Guid patient, Guid template, Guid? planId = null) =>
        c.PostAsync($"/api/patients/{patient}/documents", new { templateId = template, planId });

    private static async Task<Guid> ProposedPlanAsync(ApiClient dentist, Guid patient)
    {
        var plans = $"/api/patients/{patient}/plans";
        var plan = await dentist.ReadAsync<JsonElement>(await dentist.PostAsync(plans, new { title = "Private plan title" }));
        var id = plan.GetProperty("id").GetGuid();
        await dentist.ReadAsync<JsonElement>(await dentist.PostAsync($"{plans}/{id}/items", new { description = "Filling", tooth = 36, price = 100.5 }));
        await dentist.ReadAsync<JsonElement>(await dentist.PostAsync($"{plans}/{id}/propose"));
        return id;
    }

    [Fact]
    public async Task Another_organization_sees_nothing()
    {
        var (owner, _) = await Seed.RegisterOwnerAsync(f);
        var patient = await Seed.CreatePatientAsync(owner);
        var template = await CreateTemplateAsync(owner);
        var document = (await owner.ReadAsync<JsonElement>(await IssueAsync(owner, patient, template))).GetProperty("id").GetGuid();

        var (stranger, _) = await Seed.RegisterOwnerAsync(f);
        var theirPatient = await Seed.CreatePatientAsync(stranger);
        Assert.Empty((await stranger.ReadAsync<JsonElement>(await stranger.GetAsync(Templates))).EnumerateArray());
        Assert.Equal(HttpStatusCode.NotFound, (await stranger.GetAsync($"/api/documents/{document}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await stranger.GetAsync($"/api/patients/{patient}/documents")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await IssueAsync(stranger, theirPatient, template)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await stranger.PostAsync($"/api/documents/{document}/void", new { reason = "x" })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await ApproveAsync(stranger, template)).StatusCode);
    }

    [Fact]
    public async Task Administrator_cannot_issue_read_or_sign_a_plan_document()
    {
        var (owner, _) = await Seed.RegisterOwnerAsync(f);
        var patient = await Seed.CreatePatientAsync(owner);
        var dentist = await LoginAsync(owner, "Dentist");
        var admin = await LoginAsync(owner, "Administrator");
        var template = await CreateTemplateAsync(owner);
        await dentist.ReadAsync<JsonElement>(await ApproveAsync(dentist, template));
        var plan = await ProposedPlanAsync(dentist, patient);

        Assert.Equal(HttpStatusCode.Forbidden, (await IssueAsync(admin, patient, template, plan)).StatusCode);
        var issued = await dentist.ReadAsync<JsonElement>(await IssueAsync(dentist, patient, template, plan));
        Assert.Contains("1. Filling (tooth 36)", issued.GetProperty("body").GetString());
        var id = issued.GetProperty("id").GetGuid();

        var list = await admin.ReadAsync<JsonElement>(await admin.GetAsync($"/api/patients/{patient}/documents"));
        var row = Assert.Single(list.EnumerateArray());
        Assert.True(row.GetProperty("needsClinical").GetBoolean());
        Assert.False(row.TryGetProperty("body", out _));
        Assert.DoesNotContain("Private plan title", list.GetRawText());
        Assert.DoesNotContain("Filling", list.GetRawText());

        Assert.Equal(HttpStatusCode.Forbidden, (await admin.GetAsync($"/api/documents/{id}")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await admin.PostAsync($"/api/documents/{id}/sign", new { signedBy = "Sample" })).StatusCode);

        // Voiding stays possible, but the answer carries neither the text nor the clinician's reason.
        await dentist.ReadAsync<JsonElement>(await dentist.PostAsync($"/api/documents/{id}/void", new { reason = "Clinical reason" }));
        var after = await admin.ReadAsync<JsonElement>(await admin.GetAsync($"/api/patients/{patient}/documents"));
        Assert.DoesNotContain("Clinical reason", after.GetRawText());
    }

    [Fact]
    public async Task Draft_plans_and_plans_of_another_patient_are_refused()
    {
        var (owner, _) = await Seed.RegisterOwnerAsync(f);
        var patient = await Seed.CreatePatientAsync(owner);
        var other = await Seed.CreatePatientAsync(owner, "Karimova", "Nigina");
        var template = await CreateTemplateAsync(owner);
        var draft = (await owner.ReadAsync<JsonElement>(await owner.PostAsync($"/api/patients/{patient}/plans", new { title = "Draft" }))).GetProperty("id").GetGuid();

        Assert.Equal(HttpStatusCode.Conflict, (await IssueAsync(owner, patient, template, draft)).StatusCode);
        var proposed = await ProposedPlanAsync(owner, patient);
        Assert.Equal(HttpStatusCode.NotFound, (await IssueAsync(owner, other, template, proposed)).StatusCode);

        // An act lists only work that has been done.
        var act = await CreateTemplateAsync(owner, "{{plan_items}}", "Act");
        Assert.Equal(HttpStatusCode.Conflict, (await IssueAsync(owner, patient, act, proposed)).StatusCode);
    }

    [Fact]
    public async Task Approval_follows_the_version_and_needs_clinical_write()
    {
        var (owner, _) = await Seed.RegisterOwnerAsync(f);
        var admin = await LoginAsync(owner, "Administrator");
        var reception = await LoginAsync(owner, "Receptionist");
        var template = await CreateTemplateAsync(admin);

        Assert.Equal(HttpStatusCode.Forbidden, (await ApproveAsync(admin, template)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await reception.PostAsync(Templates, new { kind = "Other", title = "T", body = "B", language = "en" })).StatusCode);
        Assert.True((await owner.ReadAsync<JsonElement>(await ApproveAsync(owner, template))).GetProperty("isApproved").GetBoolean());

        var same = new { kind = "Consent", title = "Consent form", body = "Patient: {{patient_name}}\n{{plan_items}}", language = "en" };
        Assert.True((await admin.ReadAsync<JsonElement>(await admin.PutAsync($"{Templates}/{template}", same))).GetProperty("isApproved").GetBoolean());

        var changed = await admin.ReadAsync<JsonElement>(await admin.PutAsync($"{Templates}/{template}", new { kind = "Consent", title = "Consent form", body = "Changed", language = "en" }));
        Assert.Equal(2, changed.GetProperty("version").GetInt32());
        Assert.False(changed.GetProperty("isApproved").GetBoolean());
        Assert.Equal(HttpStatusCode.Conflict, (await owner.PostAsync($"{Templates}/{template}/approve", new { version = 1 })).StatusCode);

        await admin.ReadAsync<JsonElement>(await admin.PostAsync($"{Templates}/{template}/archive"));
        Assert.Equal(HttpStatusCode.Conflict, (await ApproveAsync(owner, template)).StatusCode);
        var patient = await Seed.CreatePatientAsync(owner);
        Assert.Equal(HttpStatusCode.Conflict, (await IssueAsync(owner, patient, template)).StatusCode);

        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PostAsync(Templates, new { kind = "Other", title = "T", body = "B", language = "de" })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PostAsync(Templates, new { kind = "Nope", title = "T", body = "B", language = "en" })).StatusCode);
    }

    [Fact]
    public async Task Signed_document_keeps_its_text_and_can_only_be_voided_with_a_reason()
    {
        var (owner, _) = await Seed.RegisterOwnerAsync(f);
        var reception = await LoginAsync(owner, "Receptionist");
        var patient = await Seed.CreatePatientAsync(owner);
        var template = await CreateTemplateAsync(owner, "Patient: {{patient_name}}");

        var unapproved = (await owner.ReadAsync<JsonElement>(await IssueAsync(reception, patient, template))).GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.Conflict, (await reception.PostAsync($"/api/documents/{unapproved}/sign", new { signedBy = "Sample" })).StatusCode);

        await owner.ReadAsync<JsonElement>(await ApproveAsync(owner, template));
        var issued = await owner.ReadAsync<JsonElement>(await IssueAsync(reception, patient, template));
        var id = issued.GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.BadRequest, (await reception.PostAsync($"/api/documents/{id}/sign", new { signedBy = " " })).StatusCode);
        var signed = await reception.ReadAsync<JsonElement>(await reception.PostAsync($"/api/documents/{id}/sign", new { signedBy = "Sample Patient" }));
        Assert.Equal("Signed", signed.GetProperty("status").GetString());
        Assert.Equal(HttpStatusCode.Conflict, (await reception.PostAsync($"/api/documents/{id}/sign", new { signedBy = "Other" })).StatusCode);

        await owner.ReadAsync<JsonElement>(await owner.PutAsync($"{Templates}/{template}", new { kind = "Consent", title = "New title", body = "New text", language = "en" }));
        var read = await reception.ReadAsync<JsonElement>(await reception.GetAsync($"/api/documents/{id}"));
        Assert.Equal(issued.GetProperty("body").GetString(), read.GetProperty("body").GetString());
        Assert.Equal("Consent form", read.GetProperty("title").GetString());

        Assert.Equal(HttpStatusCode.BadRequest, (await reception.PostAsync($"/api/documents/{id}/void", new { reason = "" })).StatusCode);
        var voided = await reception.ReadAsync<JsonElement>(await reception.PostAsync($"/api/documents/{id}/void", new { reason = "Wrong form" }));
        Assert.Equal("Voided", voided.GetProperty("status").GetString());
        Assert.Equal("Wrong form", voided.GetProperty("voidReason").GetString());
        Assert.Equal("Sample Patient", voided.GetProperty("signedBy").GetString());
        Assert.Equal(HttpStatusCode.Conflict, (await reception.PostAsync($"/api/documents/{id}/void", new { reason = "Again" })).StatusCode);
    }

    [Fact]
    public async Task Archived_patient_gets_no_new_documents_and_no_signatures_but_voiding_works()
    {
        var (owner, _) = await Seed.RegisterOwnerAsync(f);
        var patient = await Seed.CreatePatientAsync(owner);
        var template = await CreateTemplateAsync(owner, "Text");
        await owner.ReadAsync<JsonElement>(await ApproveAsync(owner, template));
        var id = (await owner.ReadAsync<JsonElement>(await IssueAsync(owner, patient, template))).GetProperty("id").GetGuid();
        Assert.True((await owner.PostAsync($"/api/patients/{patient}/archive")).IsSuccessStatusCode);

        Assert.Equal(HttpStatusCode.Conflict, (await IssueAsync(owner, patient, template)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await owner.PostAsync($"/api/documents/{id}/sign", new { signedBy = "Sample" })).StatusCode);
        await owner.ReadAsync<JsonElement>(await owner.PostAsync($"/api/documents/{id}/void", new { reason = "Archived" }));
    }

    [Fact]
    public async Task Starter_texts_are_added_once_per_language_and_unapproved()
    {
        var (owner, _) = await Seed.RegisterOwnerAsync(f);
        var first = await owner.ReadAsync<JsonElement>(await owner.PostAsync($"{Templates}/starters", new { language = "ru" }));
        Assert.Equal(9, first.GetArrayLength());
        Assert.All(first.EnumerateArray(), t => Assert.False(t.GetProperty("isApproved").GetBoolean()));
        await owner.ReadAsync<JsonElement>(await owner.PostAsync($"{Templates}/{first[0].GetProperty("id").GetGuid()}/archive"));

        Assert.Equal(0, (await owner.ReadAsync<JsonElement>(await owner.PostAsync($"{Templates}/starters", new { language = "ru" }))).GetArrayLength());
        Assert.Equal(9, (await owner.ReadAsync<JsonElement>(await owner.PostAsync($"{Templates}/starters", new { language = "tg" }))).GetArrayLength());
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PostAsync($"{Templates}/starters", new { language = "de" })).StatusCode);
        Assert.Equal(18, (await owner.ReadAsync<JsonElement>(await owner.GetAsync($"{Templates}?includeArchived=true"))).GetArrayLength());
    }

    [Fact]
    public async Task A_clinical_form_issued_without_a_plan_is_still_clinical()
    {
        var (owner, _) = await Seed.RegisterOwnerAsync(f);
        var patient = await Seed.CreatePatientAsync(owner);
        var admin = await LoginAsync(owner, "Administrator");
        var template = await CreateTemplateAsync(owner);
        var id = (await owner.ReadAsync<JsonElement>(await IssueAsync(owner, patient, template))).GetProperty("id").GetGuid();

        var list = await admin.ReadAsync<JsonElement>(await admin.GetAsync($"/api/patients/{patient}/documents"));
        Assert.True(Assert.Single(list.EnumerateArray()).GetProperty("needsClinical").GetBoolean());
        Assert.Equal(HttpStatusCode.Forbidden, (await admin.GetAsync($"/api/documents/{id}")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await admin.PostAsync($"/api/documents/{id}/sign", new { signedBy = "Sample" })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await IssueAsync(admin, patient, template)).StatusCode);
    }

    [Fact]
    public async Task An_unapproved_document_is_replaced_once_after_approval()
    {
        var (owner, _) = await Seed.RegisterOwnerAsync(f);
        var patient = await Seed.CreatePatientAsync(owner);
        var template = await CreateTemplateAsync(owner, "Patient: {{patient_name}}");
        var old = (await owner.ReadAsync<JsonElement>(await IssueAsync(owner, patient, template))).GetProperty("id").GetGuid();
        var reissue = new { reason = "Approved text" };
        Assert.Equal(HttpStatusCode.Conflict, (await owner.PostAsync($"/api/documents/{old}/reissue", reissue)).StatusCode);

        await owner.ReadAsync<JsonElement>(await ApproveAsync(owner, template));
        Assert.True((await owner.ReadAsync<JsonElement>(await owner.GetAsync($"/api/documents/{old}"))).GetProperty("canReissue").GetBoolean());
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PostAsync($"/api/documents/{old}/reissue", new { reason = " " })).StatusCode);

        var fresh = await owner.ReadAsync<JsonElement>(await owner.PostAsync($"/api/documents/{old}/reissue", reissue));
        Assert.Equal(old, fresh.GetProperty("replacesId").GetGuid());
        Assert.True(fresh.GetProperty("textApproved").GetBoolean());
        var voided = await owner.ReadAsync<JsonElement>(await owner.GetAsync($"/api/documents/{old}"));
        Assert.Equal("Voided", voided.GetProperty("status").GetString());
        Assert.Equal("Approved text", voided.GetProperty("voidReason").GetString());
        Assert.Equal(HttpStatusCode.Conflict, (await owner.PostAsync($"/api/documents/{old}/reissue", reissue)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict,
            (await owner.PostAsync($"/api/documents/{fresh.GetProperty("id").GetGuid()}/reissue", reissue)).StatusCode);

        var (stranger, _) = await Seed.RegisterOwnerAsync(f);
        Assert.Equal(HttpStatusCode.NotFound, (await stranger.PostAsync($"/api/documents/{old}/reissue", reissue)).StatusCode);
    }
}
