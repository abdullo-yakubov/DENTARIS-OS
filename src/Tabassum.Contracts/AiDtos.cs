namespace Tabassum.Contracts;

public sealed record AiStatusDto(bool Enabled, string? Provider, string? Model);
/// <summary>Task is one of: summarize, rephrase, structure. Text is user-typed free text; never pass identifiers you do not want processed.</summary>
public sealed record AiAssistRequest(string Task, string Text);
/// <summary>AI output is always a draft: it is never saved to a record or approved automatically.</summary>
public sealed record AiDraftDto(string Draft, string Provider, string Model, bool IsDraft, string Notice);
