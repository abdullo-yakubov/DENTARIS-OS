using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Dentalis.Application;
using Dentalis.Application.Abstractions;

namespace Dentalis.Infrastructure.Ai;

/// <summary>Used while AI is disabled; never called because the service short-circuits first.</summary>
public sealed class NullAiProvider : IAiProvider
{
    public string Name => "none";
    public Task<string> GenerateAsync(string prompt, CancellationToken ct) => throw new AiUnavailableException("AI is disabled.");
}

/// <summary>Local model server (Ollama-compatible /api/generate). Prompts and completions are never logged.</summary>
public sealed class OllamaAiProvider(HttpClient http, AiOptions options) : IAiProvider
{
    public string Name => "ollama";

    /// <summary>Patient text must stay on the clinic's machine: refuse non-loopback endpoints unless explicitly allowed.</summary>
    public static void ValidateEndpoint(AiOptions o)
    {
        if (!Uri.TryCreate(o.Endpoint, UriKind.Absolute, out var uri) || uri.Scheme is not ("http" or "https"))
            throw new InvalidOperationException("Ai:Endpoint must be an absolute http(s) URL.");
        var loopback = uri.IsLoopback || (IPAddress.TryParse(uri.Host, out var ip) && IPAddress.IsLoopback(ip));
        if (!loopback && !o.AllowRemoteEndpoint)
            throw new InvalidOperationException("Ai:Endpoint must be loopback (set Ai:AllowRemoteEndpoint only after a data-processing review).");
        if (string.IsNullOrWhiteSpace(o.Model)) throw new InvalidOperationException("Ai:Model is required when AI is enabled.");
    }

    public async Task<string> GenerateAsync(string prompt, CancellationToken ct)
    {
        using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        cts.CancelAfter(TimeSpan.FromSeconds(options.TimeoutSeconds));
        using var resp = await http.PostAsJsonAsync("/api/generate", new { model = options.Model, prompt, stream = false }, cts.Token);
        resp.EnsureSuccessStatusCode();
        var json = await resp.Content.ReadFromJsonAsync<JsonElement>(cts.Token);
        return json.TryGetProperty("response", out var r) ? r.GetString() ?? "" : "";
    }
}
