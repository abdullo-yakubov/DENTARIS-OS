using System.Net;
using System.Text;
using System.Text.Json;

namespace Tabassum.IntegrationTests;

[Collection("api")]
public class FileTests(TabassumFactory f)
{
    private static byte[] Pdf(string marker) => Encoding.ASCII.GetBytes($"%PDF-1.4\n% {marker}\n%%EOF");

    private async Task<(ApiClient Owner, Guid Patient)> OwnerWithPatientAsync()
    {
        var (o, _) = await Seed.RegisterOwnerAsync(f);
        return (o, await Seed.CreatePatientAsync(o));
    }

    [Fact]
    public async Task Upload_list_download_roundtrip_with_safe_headers()
    {
        var (o, p) = await OwnerWithPatientAsync();
        var bytes = Pdf(Guid.NewGuid().ToString());
        var up = await o.ReadAsync<JsonElement>(await o.UploadAsync($"/api/patients/{p}/files", bytes, "..\\..\\evil/Scan 1.pdf"));
        Assert.Equal("application/pdf", up.GetProperty("contentType").GetString());
        Assert.Equal("Scan 1.pdf", up.GetProperty("fileName").GetString());
        Assert.Equal(bytes.Length, up.GetProperty("sizeBytes").GetInt64());
        var id = up.GetProperty("id").GetGuid();

        var list = await o.ReadAsync<JsonElement>(await o.GetAsync($"/api/patients/{p}/files"));
        Assert.Equal(1, list.GetArrayLength());

        Assert.Equal(HttpStatusCode.OK, (await o.GetAsync($"/api/patients/{p}/files/{id}/content?preview=true")).StatusCode);
        var previewed = await (await o.GetAsync("/api/audit")).Content.ReadAsStringAsync();
        Assert.Contains("clinical.file.previewed", previewed);
        Assert.DoesNotContain("clinical.file.downloaded", previewed);
        var dl = await o.GetAsync($"/api/patients/{p}/files/{id}/content");
        Assert.Equal(HttpStatusCode.OK, dl.StatusCode);
        Assert.Equal(bytes, await dl.Content.ReadAsByteArrayAsync());
        Assert.Equal("attachment", dl.Content.Headers.ContentDisposition!.DispositionType);
        Assert.Contains("no-store", dl.Headers.CacheControl!.ToString());
        Assert.Contains("nosniff", string.Join(",", dl.Headers.GetValues("X-Content-Type-Options")));
    }

    [Fact]
    public async Task Content_type_is_detected_from_bytes_not_from_name()
    {
        var (o, p) = await OwnerWithPatientAsync();
        var exe = Encoding.ASCII.GetBytes("MZ\u0090\0\u0003\0\0\0 not a pdf");
        var r = await o.UploadAsync($"/api/patients/{p}/files", exe, "report.pdf");
        Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await o.UploadAsync($"/api/patients/{p}/files", [], "empty.pdf")).StatusCode);
        var png = new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0 };
        var ok = await o.ReadAsync<JsonElement>(await o.UploadAsync($"/api/patients/{p}/files", png, "x.txt"));
        Assert.Equal("image/png", ok.GetProperty("contentType").GetString());
    }

    [Fact]
    public async Task Oversized_upload_is_rejected()
    {
        var (o, p) = await OwnerWithPatientAsync();
        var big = new byte[26 * 1024 * 1024];
        Encoding.ASCII.GetBytes("%PDF-1.4").CopyTo(big, 0);
        var r = await o.UploadAsync($"/api/patients/{p}/files", big, "big.pdf");
        Assert.True(r.StatusCode is HttpStatusCode.RequestEntityTooLarge or HttpStatusCode.BadRequest, $"got {(int)r.StatusCode}");
    }

    [Fact]
    public async Task Files_require_clinical_permissions_and_authentication()
    {
        var (o, p) = await OwnerWithPatientAsync();
        var up = await o.ReadAsync<JsonElement>(await o.UploadAsync($"/api/patients/{p}/files", Pdf("x" + Guid.NewGuid()), "a.pdf"));
        var id = up.GetProperty("id").GetGuid();
        foreach (var role in new[] { "Administrator", "Receptionist" })
        {
            var (_, email) = await Seed.CreateUserAsync(o, role);
            var c = f.NewClient();
            Assert.Equal(HttpStatusCode.OK, (await c.LoginAsync(email, Seed.Password)).StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden, (await c.GetAsync($"/api/patients/{p}/files")).StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden, (await c.GetAsync($"/api/patients/{p}/files/{id}/content")).StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden, (await c.UploadAsync($"/api/patients/{p}/files", Pdf("y"), "b.pdf")).StatusCode);
        }
        var anon = f.NewClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await anon.GetAsync($"/api/patients/{p}/files/{id}/content")).StatusCode);
        // CSRF is mandatory for uploads
        var noCsrf = await o.SendAsync(HttpMethod.Post, $"/api/patients/{p}/files", new { }, csrf: false);
        Assert.True(noCsrf.StatusCode is HttpStatusCode.BadRequest or HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task Files_are_isolated_between_organizations()
    {
        var (a, pa) = await OwnerWithPatientAsync();
        var (b, pb) = await OwnerWithPatientAsync();
        var up = await a.ReadAsync<JsonElement>(await a.UploadAsync($"/api/patients/{pa}/files", Pdf("a" + Guid.NewGuid()), "a.pdf"));
        var id = up.GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.NotFound, (await b.GetAsync($"/api/patients/{pa}/files/{id}/content")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await b.GetAsync($"/api/patients/{pb}/files/{id}/content")).StatusCode); // right tenant, wrong patient
        Assert.Equal(HttpStatusCode.NotFound, (await b.GetAsync($"/api/patients/{pa}/files")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await b.PostAsync($"/api/patients/{pa}/files/{id}/archive", new { reason = "x" })).StatusCode);
    }

    [Fact]
    public async Task Archive_needs_reason_hides_file_but_keeps_bytes()
    {
        var (o, p) = await OwnerWithPatientAsync();
        var bytes = Pdf(Guid.NewGuid().ToString());
        var id = (await o.ReadAsync<JsonElement>(await o.UploadAsync($"/api/patients/{p}/files", bytes, "a.pdf"))).GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.BadRequest, (await o.PostAsync($"/api/patients/{p}/files/{id}/archive", new { reason = " " })).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await o.PostAsync($"/api/patients/{p}/files/{id}/archive", new { reason = "Uploaded to wrong patient" })).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await o.PostAsync($"/api/patients/{p}/files/{id}/archive", new { reason = "again" })).StatusCode);
        Assert.Equal(0, (await o.ReadAsync<JsonElement>(await o.GetAsync($"/api/patients/{p}/files"))).GetArrayLength());
        var all = await o.ReadAsync<JsonElement>(await o.GetAsync($"/api/patients/{p}/files?includeArchived=true"));
        Assert.Equal("Uploaded to wrong patient", all[0].GetProperty("archiveReason").GetString());
        Assert.Equal(bytes, await (await o.GetAsync($"/api/patients/{p}/files/{id}/content")).Content.ReadAsByteArrayAsync());
    }

    [Fact]
    public async Task Tampered_stored_file_fails_integrity_check_and_is_audited_without_names()
    {
        var (o, p) = await OwnerWithPatientAsync();
        var marker = "tamper-" + Guid.NewGuid().ToString("N");
        var bytes = Pdf(marker);
        var id = (await o.ReadAsync<JsonElement>(await o.UploadAsync($"/api/patients/{p}/files", bytes, "Patient-Secret-Name.pdf"))).GetProperty("id").GetGuid();
        var path = Directory.EnumerateFiles(TabassumFactory.StorageRoot, "*", SearchOption.AllDirectories).Single(x => File.ReadAllBytes(x).AsSpan().SequenceEqual(bytes));
        Assert.DoesNotContain(marker, path);
        File.WriteAllBytes(path, Pdf("TAMPERED"));
        Assert.Equal(HttpStatusCode.Conflict, (await o.GetAsync($"/api/patients/{p}/files/{id}/content")).StatusCode);
        var audit = await (await o.GetAsync("/api/audit")).Content.ReadAsStringAsync();
        Assert.Contains("clinical.file.integrity_failed", audit);
        Assert.Contains("clinical.file.uploaded", audit);
        Assert.DoesNotContain("Patient-Secret-Name", audit);
    }


    [Fact]
    public async Task Metadata_can_be_edited_and_must_point_to_the_patients_own_visit()
    {
        var (o, p) = await OwnerWithPatientAsync();
        var other = await Seed.CreatePatientAsync(o, "Karimov", "Daler");
        var (dentist, _) = await Seed.CreateUserAsync(o, "Dentist");
        async Task<Guid> Book(Guid patient, int hour) => (await o.ReadAsync<JsonElement>(await o.PostAsync("/api/appointments",
            new { patientId = patient, dentistId = dentist, startsAt = Seed.Slot(20, hour), durationMinutes = 30 }))).GetProperty("id").GetGuid();
        var mine = await Book(p, 6);
        var theirs = await Book(other, 8);
        var id = (await o.ReadAsync<JsonElement>(await o.UploadAsync($"/api/patients/{p}/files", Pdf("m" + Guid.NewGuid()), "a.pdf"))).GetProperty("id").GetGuid();

        object Meta(Guid? visit, int? tooth) => new { category = "XRay", appointmentId = visit, toothFdi = tooth, takenOn = "2026-01-15", description = "Before treatment" };
        var url = $"/api/patients/{p}/files/{id}";
        var saved = await o.ReadAsync<JsonElement>(await o.PutAsync(url, Meta(mine, 16)));
        Assert.Equal("XRay", saved.GetProperty("category").GetString());
        Assert.Equal(16, saved.GetProperty("toothFdi").GetInt32());
        Assert.Equal(mine, saved.GetProperty("appointmentId").GetGuid());
        Assert.Equal("NotScanned", saved.GetProperty("scanStatus").GetString());
        Assert.Equal(HttpStatusCode.BadRequest, (await o.PutAsync(url, Meta(theirs, 16))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await o.PutAsync(url, Meta(mine, 99))).StatusCode);
        var visits = await o.ReadAsync<JsonElement>(await o.GetAsync($"/api/patients/{p}/visits"));
        Assert.Equal(mine, Assert.Single(visits.EnumerateArray()).GetProperty("id").GetGuid());

        var (stranger, _) = await Seed.RegisterOwnerAsync(f);
        Assert.Equal(HttpStatusCode.NotFound, (await stranger.PutAsync(url, Meta(null, null))).StatusCode);
    }

    [Fact]
    public async Task Configured_key_encrypts_stored_bytes_and_tampering_is_detected()
    {
        const string activeVar = "Storage__Encryption__ActiveKeyId";
        const string keyVar = "Storage__Encryption__Keys__test1";
        // Fixed, obviously fake test key.
        var encrypted = new TabassumFactory(new()
        {
            [activeVar] = "test1",
            [keyVar] = Convert.ToBase64String(Enumerable.Repeat((byte)7, 32).ToArray()),
        });
        try
        {
            await ((IAsyncLifetime)encrypted).InitializeAsync();
            var (o, _) = await Seed.RegisterOwnerAsync(encrypted);
            var p = await Seed.CreatePatientAsync(o);
            var marker = "enc-" + Guid.NewGuid().ToString("N");
            var bytes = Pdf(marker);
            Directory.CreateDirectory(TabassumFactory.StorageRoot);
            var before = Directory.EnumerateFiles(TabassumFactory.StorageRoot, "*", SearchOption.AllDirectories).ToHashSet();
            var id = (await o.ReadAsync<JsonElement>(await o.UploadAsync($"/api/patients/{p}/files", bytes, "a.pdf"))).GetProperty("id").GetGuid();

            var path = Directory.EnumerateFiles(TabassumFactory.StorageRoot, "*", SearchOption.AllDirectories).Single(x => !before.Contains(x));
            var stored = File.ReadAllBytes(path);
            Assert.DoesNotContain(marker, Encoding.ASCII.GetString(stored));
            Assert.Equal("\0DNTLENC", Encoding.ASCII.GetString(stored, 0, 8));
            var url = $"/api/patients/{p}/files/{id}/content";
            Assert.Equal(bytes, await (await o.GetAsync(url)).Content.ReadAsByteArrayAsync());

            stored[^1] ^= 1;
            File.WriteAllBytes(path, stored);
            Assert.Equal(HttpStatusCode.Conflict, (await o.GetAsync(url)).StatusCode);
        }
        finally
        {
            Environment.SetEnvironmentVariable(activeVar, null);
            Environment.SetEnvironmentVariable(keyVar, null);
            await ((IAsyncLifetime)encrypted).DisposeAsync();
        }
    }
}
