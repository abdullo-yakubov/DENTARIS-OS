using System.Net;
using System.Text.Json;
using Dentalis.Application.Abstractions;
using Dentalis.Infrastructure.Ai;

namespace Dentalis.IntegrationTests;

[Collection("api")]
public class AiTests(DentalisFactory f)
{
    [Fact]
    public async Task Default_install_has_ai_off_status_reports_it_and_assist_is_404()
    {
        var (o, _) = await Seed.RegisterOwnerAsync(f);
        var status = await o.ReadAsync<JsonElement>(await o.GetAsync("/api/ai/status"));
        Assert.False(status.GetProperty("enabled").GetBoolean());
        Assert.Equal(HttpStatusCode.NotFound, (await o.PostAsync("/api/ai/assist", new { task = "summarize", text = "hello" })).StatusCode);
    }

    [Fact]
    public async Task Anonymous_and_non_clinical_roles_are_refused()
    {
        Assert.Equal(HttpStatusCode.Unauthorized, (await f.NewClient().GetAsync("/api/ai/status")).StatusCode);
        var (o, _) = await Seed.RegisterOwnerAsync(f);
        var (_, adminEmail) = await Seed.CreateUserAsync(o, "Administrator");
        var admin = f.NewClient(); await admin.RefreshCsrfAsync();
        Assert.Equal(HttpStatusCode.OK, (await admin.LoginAsync(adminEmail, Seed.Password)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await admin.GetAsync("/api/ai/status")).StatusCode);
    }

    [Theory]
    [InlineData("http://127.0.0.1:11434", false, true)]
    [InlineData("http://localhost:11434", false, true)]
    [InlineData("http://[::1]:11434", false, true)]
    [InlineData("http://10.0.0.5:11434", false, false)]
    [InlineData("https://api.example.com", false, false)]
    [InlineData("https://api.example.com", true, true)]
    [InlineData("file:///etc/passwd", true, false)]
    [InlineData("not a url", true, false)]
    public void Endpoint_must_be_loopback_unless_explicitly_allowed(string endpoint, bool allowRemote, bool ok)
    {
        var o = new AiOptions { Enabled = true, Endpoint = endpoint, AllowRemoteEndpoint = allowRemote, Model = "m" };
        if (ok) OllamaAiProvider.ValidateEndpoint(o);
        else Assert.Throws<InvalidOperationException>(() => OllamaAiProvider.ValidateEndpoint(o));
    }

    [Fact]
    public void Model_is_required_when_enabled() =>
        Assert.Throws<InvalidOperationException>(() => OllamaAiProvider.ValidateEndpoint(new AiOptions { Enabled = true }));
}
