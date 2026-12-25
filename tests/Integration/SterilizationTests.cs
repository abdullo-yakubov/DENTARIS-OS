using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Dentalis.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Dentalis.IntegrationTests;

[Collection("api")]
public class SterilizationTests(DentalisFactory f)
{
    private static async Task<Guid> IdAsync(ApiClient c, string url, object body)
    {
        var dto = await c.ReadAsync<JsonElement>(await c.PostAsync(url, body));
        return dto.GetProperty("id").GetGuid();
    }

    private static async Task<Guid> CycleAsync(ApiClient c, bool passed = true)
    {
        var equipment = await IdAsync(c, "/api/operations/equipment", new { name = "Autoclave", kind = "Autoclave" });
        return await IdAsync(c, "/api/operations/sterilization",
            new { equipmentId = equipment, batchCode = $"B-{Guid.NewGuid().ToString("N")[..6]}", program = "134C", passed, note = passed ? null : "Indicator failed" });
    }

    private static async Task<(Guid Patient, Guid Visit)> VisitAsync(ApiClient owner, DateTimeOffset at)
    {
        var (dentistId, _) = await Seed.CreateUserAsync(owner, "Dentist");
        var patient = await Seed.CreatePatientAsync(owner, $"Rahimov-{Guid.NewGuid().ToString("N")[..6]}");
        var visit = await IdAsync(owner, "/api/appointments", new { patientId = patient, dentistId, startsAt = at, durationMinutes = 30 });
        return (patient, visit);
    }

    private static async Task AssertCodeAsync(HttpResponseMessage r, string code)
    {
        Assert.Equal(HttpStatusCode.Conflict, r.StatusCode);
        var body = await r.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(code, body.GetProperty("code").GetString());
    }

    private static Task<HttpResponseMessage> LinkAsync(ApiClient c, Guid visit, Guid cycle) =>
        c.PostAsync($"/api/sterilization/visits/{visit}", new { cycleId = cycle });

    [Fact]
    public async Task A_recalled_cycle_lists_exposed_patients_and_is_refused_afterwards()
    {
        var (owner, _) = await Seed.RegisterOwnerAsync(f);
        // The visit ends after the cycle run, which is "now".
        var (patient, visit) = await VisitAsync(owner, Seed.Slot(1, 9));
        var (_, later) = await VisitAsync(owner, Seed.Slot(2, 9));
        var cycle = await CycleAsync(owner);

        var uses = await owner.ReadAsync<JsonElement>(await LinkAsync(owner, visit, cycle));
        Assert.Equal(cycle, uses[0].GetProperty("cycleId").GetGuid());
        await AssertCodeAsync(await LinkAsync(owner, visit, cycle), "sterilization.already_linked");

        var recall = await owner.PostAsync($"/api/sterilization/cycles/{cycle}/recall", new { reason = "Biological test positive" });
        Assert.Equal(HttpStatusCode.NoContent, recall.StatusCode);

        var report = await owner.ReadAsync<JsonElement>(await owner.GetAsync($"/api/sterilization/cycles/{cycle}/exposure"));
        Assert.True(report.GetProperty("failed").GetBoolean());
        var exposed = Assert.Single(report.GetProperty("visits").EnumerateArray().ToList());
        Assert.Equal(patient, exposed.GetProperty("patientId").GetGuid());

        var alerts = await owner.ReadAsync<JsonElement>(await owner.GetAsync("/api/sterilization/alerts"));
        Assert.Equal(cycle, Assert.Single(alerts.EnumerateArray().ToList()).GetProperty("cycleId").GetGuid());

        await AssertCodeAsync(await LinkAsync(owner, later, cycle), "sterilization.cycle_failed");
        await AssertCodeAsync(await owner.PostAsync($"/api/sterilization/cycles/{cycle}/recall", new { reason = "Again" }), "sterilization.already_failed");
    }

    [Fact]
    public async Task Failed_expired_and_late_cycles_are_refused()
    {
        var (owner, _) = await Seed.RegisterOwnerAsync(f);
        var (_, past) = await VisitAsync(owner, Seed.Slot(-2, 9));
        var (_, far) = await VisitAsync(owner, Seed.Slot(40, 9));
        var good = await CycleAsync(owner);
        var failed = await CycleAsync(owner, passed: false);

        await AssertCodeAsync(await LinkAsync(owner, far, failed), "sterilization.cycle_failed");
        await AssertCodeAsync(await LinkAsync(owner, far, good), "sterilization.cycle_expired");
        await AssertCodeAsync(await LinkAsync(owner, past, good), "sterilization.cycle_after_visit");
    }

    [Fact]
    public async Task Cancelling_keeps_history_and_the_table_is_append_only()
    {
        var (owner, _) = await Seed.RegisterOwnerAsync(f);
        var (_, visit) = await VisitAsync(owner, Seed.Slot(1, 11));
        var cycle = await CycleAsync(owner);
        var uses = await owner.ReadAsync<JsonElement>(await LinkAsync(owner, visit, cycle));
        var use = uses[0].GetProperty("id").GetGuid();

        var cancelled = await owner.ReadAsync<JsonElement>(await owner.PostAsync($"/api/sterilization/uses/{use}/cancel", new { reason = "Wrong pack" }));

        var entry = Assert.Single(cancelled.EnumerateArray().ToList());
        Assert.True(entry.GetProperty("cancelled").GetBoolean());
        Assert.Equal("Wrong pack", entry.GetProperty("cancelReason").GetString());
        await AssertCodeAsync(await owner.PostAsync($"/api/sterilization/uses/{use}/cancel", new { reason = "Again" }), "sterilization.already_cancelled");

        using var scope = f.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<DentalisDbContext>();
        await Assert.ThrowsAnyAsync<Exception>(() => db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM \"SterilizationUses\" WHERE \"Id\" = {use}"));
    }

    [Fact]
    public async Task Links_are_isolated_by_organization_and_need_a_write_permission()
    {
        var (owner, _) = await Seed.RegisterOwnerAsync(f);
        var (stranger, _) = await Seed.RegisterOwnerAsync(f);
        var (_, visit) = await VisitAsync(owner, Seed.Slot(1, 13));
        var (_, strangerVisit) = await VisitAsync(stranger, Seed.Slot(1, 13));
        var cycle = await CycleAsync(owner);
        Assert.True((await LinkAsync(owner, visit, cycle)).IsSuccessStatusCode);

        Assert.Equal(HttpStatusCode.NotFound, (await LinkAsync(stranger, strangerVisit, cycle)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await stranger.GetAsync($"/api/sterilization/cycles/{cycle}/exposure")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await stranger.GetAsync($"/api/sterilization/visits/{visit}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await stranger.PostAsync($"/api/sterilization/cycles/{cycle}/recall", new { reason = "Not mine" })).StatusCode);

        var (_, email) = await Seed.CreateUserAsync(owner, "Receptionist");
        var reception = f.NewClient();
        await reception.LoginAsync(email, Seed.Password);
        Assert.Equal(HttpStatusCode.Forbidden, (await LinkAsync(reception, visit, cycle)).StatusCode);
    }
}
