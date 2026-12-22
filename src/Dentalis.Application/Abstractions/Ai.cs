namespace Dentalis.Application.Abstractions;

/// <summary>AI is optional and OFF by default. Nothing in the platform requires it.</summary>
public sealed class AiOptions
{
    public bool Enabled { get; set; }
    /// <summary>Local Ollama-compatible endpoint. Non-loopback hosts are refused unless <see cref="AllowRemoteEndpoint"/> is set.</summary>
    public string Endpoint { get; set; } = "http://127.0.0.1:11434";
    public string Model { get; set; } = "";
    public bool AllowRemoteEndpoint { get; set; }
    public int TimeoutSeconds { get; set; } = 60;
    public int MaxInputChars { get; set; } = 4000;
    public int MaxOutputChars { get; set; } = 8000;
}

/// <summary>Text-generation port. Implementations must not log prompts or completions.</summary>
public interface IAiProvider
{
    string Name { get; }
    Task<string> GenerateAsync(string prompt, CancellationToken ct);
}
