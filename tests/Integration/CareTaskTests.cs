using System.Net;
using System.Text.Json;
using Tabassum.Application.Abstractions;
using Tabassum.Application.Tasks;
using Tabassum.Infrastructure.Modules;
using Tabassum.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Tabassum.IntegrationTests;

[Collection("api")]
public class CareTaskTests(TabassumFactory f)
{
    private sealed class OrgContext(Guid organizationId) : ITenantContext
    {
        public Guid? OrganizationId => organizationId;
        public Guid? UserId => null;
        public string? IpAddress => null;
    }

    private sealed class FixedClock(DateTimeOffset now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => now;
    }

    private async Task RunEngineAsync(string tag, DateTimeOffset now)
    {
        using var scope = f.Services.CreateScope();
        var options = scope.ServiceProvider.GetRequiredService<DbContextOptions<TabassumDbContext>>();
        var shared = scope.ServiceProvider.GetRequiredService<TabassumDbContext>();
        var org = await shared.Organizations.IgnoreQueryFilters().Where(o => o.Name == $"Org {tag}").Select(o => o.Id).SingleAsync();
        var clock = new FixedClock(now);
        await using var db = new TabassumDbContext(options, new OrgContext(org), clock);
        await new CareTaskEngine(db, clock).RunAsync(org, CancellationToken.None);
    }

    private static string NewTag() => Guid.NewGuid().ToString("N")[..8];

    private static async Task<Guid> IdAsync(ApiClient c, string url, object body)
    {
        var dto = await c.ReadAsync<JsonElement>(await c.PostAsync(url, body));
        return dto.GetProperty("id").GetGuid();
    }

    private static Task<Guid> LowItemAsync(ApiClient c, string name = "Gloves") =>
        IdAsync(c, "/api/inventory/items", new { name, unit = "pcs", minLevel = 5 });

    private static async Task<List<JsonElement>> TasksAsync(ApiClient c, string view = "open")
    {
        var list = await c.ReadAsync<JsonElement>(await c.GetAsync($"/api/tasks?view={view}"));
        return list.GetProperty("items").EnumerateArray().ToList();
    }

    private static List<string> Kinds(IEnumerable<JsonElement> tasks) =>
        tasks.Select(t => t.GetProperty("kind").GetString()!).Order(StringComparer.Ordinal).ToList();

    private static async Task RunAsync(ApiClient c) => Assert.Equal(HttpStatusCode.OK, (await c.PostAsync("/api/tasks/run")).StatusCode);

    private async Task<ApiClient> AsAsync(ApiClient owner, string role)
    {
        var (_, email) = await Seed.CreateUserAsync(owner, role);
        var client = f.NewClient();
        Assert.Equal(HttpStatusCode.OK, (await client.LoginAsync(email, Seed.Password)).StatusCode);
        return client;
    }

    [Fact]
    public async Task Each_role_sees_only_its_kinds_and_the_counts_match()
    {
        var tag = NewTag();
        var (owner, _) = await Seed.RegisterOwnerAsync(f, tag);
        var (dentistId, _) = await Seed.CreateUserAsync(owner, "Dentist");
        var patient = await Seed.CreatePatientAsync(owner);
        await IdAsync(owner, "/api/appointments", new { patientId = patient, dentistId, startsAt = Seed.Slot(41, 9), durationMinutes = 30 });
        var invoice = await IdAsync(owner, "/api/invoices", new { patientId = patient, lines = new[] { new { description = "Filling", quantity = 1, unitPrice = 100m, tooth = (int?)null } } });
        Assert.True((await owner.PostAsync($"/api/invoices/{invoice}/issue")).IsSuccessStatusCode);
        await LowItemAsync(owner);

        // Forty days later: the invoice is old debt and the first visit is tomorrow.
        await RunEngineAsync(tag, Seed.Slot(40, 6));

        var all = await TasksAsync(owner);
        Assert.Equal(new[] { "Debt", "HealthMissing", "LowStock", "UnconfirmedVisit" }, Kinds(all));

        var admin = await AsAsync(owner, "Administrator");
        var dentist = await AsAsync(owner, "Dentist");
        var reception = await AsAsync(owner, "Receptionist");
        Assert.Equal(new[] { "Debt", "LowStock", "UnconfirmedVisit" }, Kinds(await TasksAsync(admin)));
        Assert.Equal(new[] { "HealthMissing", "LowStock", "UnconfirmedVisit" }, Kinds(await TasksAsync(dentist)));
        Assert.Equal(new[] { "Debt", "UnconfirmedVisit" }, Kinds(await TasksAsync(reception)));

        var adminList = await admin.ReadAsync<JsonElement>(await admin.GetAsync("/api/tasks?view=upcoming"));
        Assert.Equal(3, adminList.GetProperty("counts").GetProperty("upcoming").GetInt32());
        Assert.Equal(3, adminList.GetProperty("total").GetInt32());
        Assert.DoesNotContain("HealthMissing", adminList.GetProperty("kinds").EnumerateArray().Select(k => k.GetString()));

        var health = all.Single(t => t.GetProperty("kind").GetString() == "HealthMissing").GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.NotFound, (await admin.GetAsync($"/api/tasks/{health}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await admin.PostAsync($"/api/tasks/{health}/done", new { version = 0 })).StatusCode);
    }

    [Fact]
    public async Task Repeated_and_concurrent_runs_create_no_duplicates_and_receiving_stock_resolves_the_task()
    {
        var (owner, email) = await Seed.RegisterOwnerAsync(f);
        var item = await LowItemAsync(owner);
        var second = f.NewClient();
        await second.LoginAsync(email, Seed.Password);
        await second.RefreshCsrfAsync();
        await owner.RefreshCsrfAsync();

        var runs = await Task.WhenAll(owner.PostAsync("/api/tasks/run"), second.PostAsync("/api/tasks/run"), owner.PostAsync("/api/tasks/run"));
        Assert.All(runs, r => Assert.Equal(HttpStatusCode.OK, r.StatusCode));
        Assert.Single(await TasksAsync(owner));

        var received = await owner.PostAsync($"/api/inventory/items/{item}/receive", new { batchNumber = "A1", expiresOn = (DateOnly?)null, quantity = 50, unitCost = 1m });
        Assert.True(received.IsSuccessStatusCode);
        await RunAsync(owner);

        Assert.Empty(await TasksAsync(owner));
        var done = Assert.Single(await TasksAsync(owner, "done"));
        Assert.True(done.GetProperty("resolvedBySystem").GetBoolean());
    }

    [Fact]
    public async Task Preview_writes_nothing()
    {
        var (owner, _) = await Seed.RegisterOwnerAsync(f);
        await LowItemAsync(owner);

        var preview = await owner.ReadAsync<JsonElement>(await owner.PostAsync("/api/tasks/rules/preview", new { rules = Array.Empty<object>() }));

        var low = preview.GetProperty("rows").EnumerateArray().Single(r => r.GetProperty("kind").GetString() == "LowStock");
        Assert.Equal(1, low.GetProperty("created").GetInt32());
        Assert.Empty(await TasksAsync(owner));
    }

    [Fact]
    public async Task Manual_tasks_are_private_audited_and_optimistically_locked()
    {
        var (owner, _) = await Seed.RegisterOwnerAsync(f);
        var reception = await AsAsync(owner, "Receptionist");
        var other = await AsAsync(owner, "Receptionist");

        var id = await IdAsync(reception, "/api/tasks", new { title = "Call the supplier", clinical = false });
        Assert.Empty(await TasksAsync(other));
        Assert.Single(await TasksAsync(owner));
        var badge = await reception.ReadAsync<JsonElement>(await reception.GetAsync("/api/tasks/count"));
        Assert.Equal(1, badge.GetProperty("count").GetInt32());
        Assert.Equal(HttpStatusCode.Forbidden, (await reception.PostAsync("/api/tasks", new { title = "x", clinical = true })).StatusCode);

        Assert.True((await reception.PostAsync($"/api/tasks/{id}/start", new { version = 0 })).IsSuccessStatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await reception.PostAsync($"/api/tasks/{id}/done", new { version = 0 })).StatusCode);
        Assert.True((await reception.PostAsync($"/api/tasks/{id}/done", new { version = 1 })).IsSuccessStatusCode);

        var detail = await reception.ReadAsync<JsonElement>(await reception.GetAsync($"/api/tasks/{id}"));
        Assert.Equal(new[] { "Created", "Started", "Completed" }, detail.GetProperty("history").EnumerateArray().Select(e => e.GetProperty("type").GetString()!).ToList());

        using var scope = f.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<TabassumDbContext>();
        await Assert.ThrowsAnyAsync<Exception>(() => db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM \"CareTaskEvents\" WHERE \"TaskId\" = {id}"));
    }

    [Fact]
    public async Task Rule_settings_belong_to_one_organization()
    {
        var (first, _) = await Seed.RegisterOwnerAsync(f);
        var (second, _) = await Seed.RegisterOwnerAsync(f);
        var saved = await first.PutAsync("/api/tasks/rules/LowStock", new { enabled = false, threshold = 0, priority = "Normal", dueInDays = 2, assigneeRole = "Administrator" });
        Assert.True(saved.IsSuccessStatusCode);

        var rules = await second.ReadAsync<JsonElement>(await second.GetAsync("/api/tasks/rules"));

        Assert.True(rules.EnumerateArray().Single(r => r.GetProperty("kind").GetString() == "LowStock").GetProperty("enabled").GetBoolean());
    }

    [Fact]
    public async Task Background_pass_keeps_organizations_apart()
    {
        var (first, _) = await Seed.RegisterOwnerAsync(f);
        var (secondOwner, _) = await Seed.RegisterOwnerAsync(f);
        await LowItemAsync(first, "First gloves");
        await LowItemAsync(secondOwner, "Second gloves");
        var runner = f.Services.GetRequiredService<CareAutomationRunner>();

        Assert.True(await runner.RunOnceAsync(CancellationToken.None) >= 2);
        await runner.RunOnceAsync(CancellationToken.None);

        var mine = Assert.Single(await TasksAsync(first));
        var theirs = Assert.Single(await TasksAsync(secondOwner));
        Assert.Equal("First gloves", mine.GetProperty("params").GetProperty("name").GetString());
        Assert.Equal("Second gloves", theirs.GetProperty("params").GetProperty("name").GetString());

        var foreign = mine.GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.NotFound, (await secondOwner.GetAsync($"/api/tasks/{foreign}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await secondOwner.PostAsync($"/api/tasks/{foreign}/done", new { version = 0 })).StatusCode);
    }
}
