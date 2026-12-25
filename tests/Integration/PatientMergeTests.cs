using System.Net;
using System.Text;
using System.Text.Json;
using Dentalis.Application.Abstractions;
using Dentalis.Application;
using Dentalis.Domain.Common;
using Dentalis.Domain.Messaging;
using Dentalis.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Dentalis.IntegrationTests;

[Collection("api")]
public class PatientMergeTests(DentalisFactory f)
{
    private async Task<(ApiClient Owner, Guid Master, Guid Merged)> TwoCardsAsync()
    {
        var (o, _) = await Seed.RegisterOwnerAsync(f);
        var master = await Seed.CreatePatientAsync(o, "Раҳимов", "Фаррух", "+992901112233");
        var merged = await Seed.CreatePatientAsync(o, "Рахимов", "Фаррух", "901112233");
        return (o, master, merged);
    }

    private static async Task<JsonElement> CompareAsync(ApiClient c, Guid master, Guid merged) =>
        await c.ReadAsync<JsonElement>(await c.GetAsync($"/api/patients/merge/compare?master={master}&merged={merged}"));

    private static async Task<string> NumberAsync(ApiClient c, Guid master, Guid merged) =>
        (await CompareAsync(c, master, merged)).GetProperty("merged").GetProperty("number").GetRawText();

    private static object Request(Guid master, Guid merged, string confirmation, params string[] take) =>
        new { masterId = master, mergedId = merged, takeFromMerged = take, reason = "Same person", confirmation };

    private static (int Master, int Merged) Count(JsonElement compare, string kind)
    {
        foreach (var c in compare.GetProperty("counts").EnumerateArray())
            if (c.GetProperty("kind").GetString() == kind) return (c.GetProperty("master").GetInt32(), c.GetProperty("merged").GetInt32());
        return (0, 0);
    }

    private static async Task BookAsync(ApiClient c, Guid patient, Guid dentist, DateTimeOffset at) =>
        await c.ReadAsync<JsonElement>(await c.PostAsync("/api/appointments",
            new { patientId = patient, dentistId = dentist, startsAt = at, durationMinutes = 60 }));

    [Fact]
    public async Task Merge_moves_rows_without_changing_money_or_stock_and_undo_restores_them()
    {
        var (o, master, merged) = await TwoCardsAsync();
        var (dentist, _) = await Seed.CreateUserAsync(o, "Dentist");
        await BookAsync(o, merged, dentist, Seed.Slot(10, 6));
        await o.ReadAsync<JsonElement>(await o.UploadAsync($"/api/patients/{merged}/files",
            Encoding.ASCII.GetBytes($"%PDF-1.4\n% {Guid.NewGuid()}\n%%EOF"), "a.pdf"));
        await o.ReadAsync<JsonElement>(await o.PostAsync($"/api/patients/{merged}/health", new { kind = "Allergy", name = "Lidocaine" }));

        var invoice = (await o.ReadAsync<JsonElement>(await o.PostAsync("/api/invoices",
            new { patientId = merged, lines = new[] { new { description = "Filling", quantity = 1, unitPrice = 100m, tooth = (int?)null } } }))).GetProperty("id").GetGuid();
        await o.ReadAsync<JsonElement>(await o.PostAsync($"/api/invoices/{invoice}/issue"));
        Assert.True((await o.PostAsync($"/api/invoices/{invoice}/payments",
            new { amount = 40m, method = "Cash", idempotencyKey = Guid.NewGuid().ToString() })).IsSuccessStatusCode);
        var item = (await o.ReadAsync<JsonElement>(await o.PostAsync("/api/inventory/items", new { name = "Composite", unit = "pcs", minLevel = 1 }))).GetProperty("id").GetGuid();
        Assert.True((await o.PostAsync($"/api/inventory/items/{item}/receive",
            new { batchNumber = "B1", expiresOn = "2031-01-01", quantity = 5, unitCost = 2.5m })).IsSuccessStatusCode);

        async Task<(decimal Total, decimal Paid, decimal Balance, string Stock)> Snapshot()
        {
            var i = await o.ReadAsync<JsonElement>(await o.GetAsync($"/api/invoices/{invoice}"));
            var stock = await (await o.GetAsync("/api/inventory/items")).Content.ReadAsStringAsync();
            return (i.GetProperty("total").GetDecimal(), i.GetProperty("paid").GetDecimal(), i.GetProperty("balance").GetDecimal(), stock);
        }

        var money = await Snapshot();
        var before = await CompareAsync(o, master, merged);
        Assert.True(before.GetProperty("requiresClinicalReview").GetBoolean());
        Assert.DoesNotContain("Lidocaine", before.GetRawText());

        var result = await o.ReadAsync<JsonElement>(await o.PostAsync("/api/patients/merge",
            Request(master, merged, before.GetProperty("merged").GetProperty("number").GetRawText())));
        Assert.True(result.GetProperty("movedRows").GetInt32() >= 4);

        var after = await CompareAsync(o, master, merged);
        foreach (var kind in new[] { "Appointment", "PatientFile", "Invoice", "HealthItem" })
        {
            Assert.Equal(Count(before, kind).Merged + Count(before, kind).Master, Count(after, kind).Master);
            Assert.Equal(0, Count(after, kind).Merged);
        }
        Assert.Equal(money, await Snapshot());
        var info = await o.ReadAsync<JsonElement>(await o.GetAsync($"/api/patients/{merged}/merge-info"));
        Assert.Equal(master, info.GetProperty("mergedIntoId").GetGuid());
        Assert.Equal(HttpStatusCode.Conflict, (await o.UploadAsync($"/api/patients/{merged}/files", Encoding.ASCII.GetBytes("%PDF-1.4"), "b.pdf")).StatusCode);

        var id = result.GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.BadRequest, (await o.PostAsync($"/api/patients/merge/{id}/undo", new { reason = " " })).StatusCode);
        await o.ReadAsync<JsonElement>(await o.PostAsync($"/api/patients/merge/{id}/undo", new { reason = "Two different people" }));
        var restored = await CompareAsync(o, master, merged);
        foreach (var kind in new[] { "Appointment", "PatientFile", "Invoice", "HealthItem" })
            Assert.Equal(Count(before, kind), Count(restored, kind));
        Assert.Equal(money, await Snapshot());
        Assert.False(restored.GetProperty("merged").GetProperty("isArchived").GetBoolean());
        Assert.Equal(HttpStatusCode.Conflict, (await o.PostAsync($"/api/patients/merge/{id}/undo", new { reason = "again" })).StatusCode);

        var audit = await (await o.GetAsync("/api/audit")).Content.ReadAsStringAsync();
        Assert.Contains("patient.merged", audit);
        Assert.Contains("patient.merge_undone", audit);
    }

    [Fact]
    public async Task Merge_takes_chosen_fields_from_the_other_card()
    {
        var (o, master, merged) = await TwoCardsAsync();
        var number = await NumberAsync(o, master, merged);
        await o.ReadAsync<JsonElement>(await o.PostAsync("/api/patients/merge", Request(master, merged, number, "Phone")));
        var compare = await CompareAsync(o, master, merged);
        Assert.Equal(compare.GetProperty("merged").GetProperty("phone").GetString(), compare.GetProperty("master").GetProperty("phone").GetString());
    }

    [Fact]
    public async Task Unsafe_requests_are_refused()
    {
        var (o, master, merged) = await TwoCardsAsync();
        var number = await NumberAsync(o, master, merged);
        Assert.Equal(HttpStatusCode.Conflict, (await o.PostAsync("/api/patients/merge", Request(master, master, number))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await o.PostAsync("/api/patients/merge", Request(master, merged, "0"))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await o.PostAsync("/api/patients/merge", Request(master, merged, number, "Number"))).StatusCode);

        var (dentist, _) = await Seed.CreateUserAsync(o, "Dentist");
        var (other, _) = await Seed.CreateUserAsync(o, "Dentist");
        await BookAsync(o, master, dentist, Seed.Slot(12, 6));
        await BookAsync(o, merged, other, Seed.Slot(12, 6));
        var overlap = await o.PostAsync("/api/patients/merge", Request(master, merged, number));
        Assert.Equal(HttpStatusCode.Conflict, overlap.StatusCode);
        Assert.Contains("merge.appointment_overlap", await overlap.Content.ReadAsStringAsync());

        var third = await Seed.CreatePatientAsync(o, "Raximov", "Farrux");
        var fourth = await Seed.CreatePatientAsync(o, "Raximov", "Farrux");
        await o.ReadAsync<JsonElement>(await o.PostAsync("/api/patients/merge", Request(third, fourth, await NumberAsync(o, third, fourth))));
        var again = await o.PostAsync("/api/patients/merge", Request(fourth, third, await NumberAsync(o, fourth, third)));
        Assert.Equal(HttpStatusCode.Conflict, again.StatusCode);
    }

    [Fact]
    public async Task Candidates_list_duplicates_until_dismissed()
    {
        var (o, master, merged) = await TwoCardsAsync();
        async Task<int> Total() => (await o.ReadAsync<JsonElement>(await o.GetAsync("/api/patients/merge/candidates"))).GetProperty("total").GetInt32();
        Assert.Equal(1, await Total());
        Assert.Equal(HttpStatusCode.NoContent, (await o.PostAsync("/api/patients/merge/dismiss", new { patientAId = merged, patientBId = master })).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await o.PostAsync("/api/patients/merge/dismiss", new { patientAId = master, patientBId = merged })).StatusCode);
        Assert.Equal(0, await Total());
    }

    [Fact]
    public async Task Merge_data_is_isolated_between_organizations()
    {
        var (a, master, merged) = await TwoCardsAsync();
        var number = await NumberAsync(a, master, merged);
        var (b, _) = await Seed.RegisterOwnerAsync(f);

        Assert.Equal(HttpStatusCode.NotFound, (await b.GetAsync($"/api/patients/merge/compare?master={master}&merged={merged}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await b.PostAsync("/api/patients/merge", Request(master, merged, number))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await b.PostAsync("/api/patients/merge/dismiss", new { patientAId = master, patientBId = merged })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await b.GetAsync($"/api/patients/{merged}/merge-info")).StatusCode);

        var id = (await a.ReadAsync<JsonElement>(await a.PostAsync("/api/patients/merge", Request(master, merged, number)))).GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.NotFound, (await b.PostAsync($"/api/patients/merge/{id}/undo", new { reason = "x" })).StatusCode);
        Assert.Equal(0, (await b.ReadAsync<JsonElement>(await b.GetAsync("/api/patients/merge/history"))).GetProperty("total").GetInt32());
        Assert.Equal(0, (await b.ReadAsync<JsonElement>(await b.GetAsync("/api/patients/merge/candidates"))).GetProperty("total").GetInt32());
        Assert.Equal(1, (await a.ReadAsync<JsonElement>(await a.GetAsync("/api/patients/merge/history"))).GetProperty("total").GetInt32());
    }

    [Theory]
    [InlineData("Administrator", HttpStatusCode.OK)]
    [InlineData("Receptionist", HttpStatusCode.Forbidden)]
    [InlineData("Dentist", HttpStatusCode.Forbidden)]
    [InlineData("Manager", HttpStatusCode.Forbidden)]
    public async Task Merging_requires_its_own_permission(string role, HttpStatusCode expected)
    {
        var (o, master, merged) = await TwoCardsAsync();
        var (_, email) = await Seed.CreateUserAsync(o, role);
        var c = f.NewClient();
        Assert.Equal(HttpStatusCode.OK, (await c.LoginAsync(email, Seed.Password)).StatusCode);
        Assert.Equal(expected, (await c.GetAsync("/api/patients/merge/candidates")).StatusCode);
        Assert.Equal(expected, (await c.GetAsync($"/api/patients/merge/compare?master={master}&merged={merged}")).StatusCode);
        Assert.Equal(expected, (await c.GetAsync("/api/patients/merge/history")).StatusCode);
        if (expected == HttpStatusCode.Forbidden)
            Assert.Equal(expected, (await c.PostAsync("/api/patients/merge", Request(master, merged, "1"))).StatusCode);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task A_refusal_on_either_card_survives_the_merge(bool refusalOnMaster)
    {
        var (o, master, merged) = await TwoCardsAsync();
        Guid refused = refusalOnMaster ? master : merged, agreed = refusalOnMaster ? merged : master;
        await using var scope = f.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<DentalisDbContext>();
        var org = await db.Patients.IgnoreQueryFilters().Where(p => p.Id == master).Select(p => p.OrganizationId).SingleAsync();
        ConsentRecord Record(Guid patient, bool granted, int minutesAgo)
        {
            var c = ConsentRecord.Create(patient, MessageChannel.Sms, granted, ConsentSource.Verbal, null, Guid.NewGuid(), DateTimeOffset.UtcNow.AddMinutes(-minutesAgo));
            c.OrganizationId = org;
            return c;
        }
        db.ConsentRecords.AddRange(Record(refused, false, 60), Record(agreed, true, 5));
        await db.SaveChangesAsync();

        await o.ReadAsync<JsonElement>(await o.PostAsync("/api/patients/merge", Request(master, merged, await NumberAsync(o, master, merged))));

        var history = await db.ConsentRecords.IgnoreQueryFilters().AsNoTracking().Where(c => c.PatientId == master)
            .OrderByDescending(c => c.RecordedAt).ToListAsync();
        Assert.Equal(3, history.Count);
        Assert.False(history[0].Granted);
    }

    [Fact]
    public async Task The_database_refuses_new_rows_for_a_merged_card()
    {
        var (o, master, merged) = await TwoCardsAsync();
        await o.ReadAsync<JsonElement>(await o.PostAsync("/api/patients/merge", Request(master, merged, await NumberAsync(o, master, merged))));
        await using var scope = f.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<DentalisDbContext>();
        var consent = ConsentRecord.Create(merged, MessageChannel.Sms, true, ConsentSource.Verbal, null, Guid.NewGuid(), DateTimeOffset.UtcNow);
        consent.OrganizationId = await db.Patients.IgnoreQueryFilters().Where(p => p.Id == master).Select(p => p.OrganizationId).SingleAsync();
        db.ConsentRecords.Add(consent);
        var refused = await Assert.ThrowsAsync<ConflictException>(() => db.SaveChangesAsync());
        Assert.Equal("merge.card_merged", refused.Code);

        // A later migration that adds a patient table must add the trigger too.
        var guarded = await db.Database.SqlQueryRaw<string>("SELECT tgrelid::regclass::text AS \"Value\" FROM pg_trigger WHERE tgname = 'trg_patient_not_merged'").ToListAsync();
        var expected = db.Model.GetEntityTypes().Where(t => t.FindProperty("PatientId") is not null && t.GetTableName() is not null)
            .Select(t => t.GetTableName()!).Distinct();
        Assert.Empty(expected.Except(guarded.Select(t => t.Trim('"'))));
    }

    [Fact]
    public async Task Every_patient_scoped_entity_is_covered_by_the_merge()
    {
        await using var scope = f.Services.CreateAsyncScope();
        var model = scope.ServiceProvider.GetRequiredService<DentalisDbContext>().Model;
        var covered = scope.ServiceProvider.GetRequiredService<IPatientRowStore>().EntityNames;
        var tenantTypes = model.GetEntityTypes()
            .Where(t => typeof(ITenantOwned).IsAssignableFrom(t.ClrType) && t.BaseType is null && !t.IsOwned() && t.GetTableName() is not null)
            .ToList();

        var expected = tenantTypes.Where(t => t.FindProperty("PatientId") is not null).Select(t => t.ClrType.Name).Order(StringComparer.Ordinal);
        Assert.Equal(expected, covered);
        Assert.Contains("Appointment", covered);
        Assert.Contains("PatientFile", covered);

        // A patient reference under another name would silently stay on the merged card.
        string[] ownColumns = ["PatientMerge", "PatientDuplicateDismissal"];
        var missed = tenantTypes.Where(t => !ownColumns.Contains(t.ClrType.Name))
            .SelectMany(t => t.GetProperties()
                .Where(p => p.Name != "PatientId" && p.Name.Contains("Patient", StringComparison.Ordinal) && p.Name.EndsWith("Id", StringComparison.Ordinal))
                .Select(p => $"{t.ClrType.Name}.{p.Name}"));
        Assert.Empty(missed);
    }
}
