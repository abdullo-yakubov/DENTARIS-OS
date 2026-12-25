namespace Tabassum.Application;

public abstract class AppException(string message) : Exception(message);
public sealed class NotFoundException(string message = "Not found.") : AppException(message);
/// <param name="code">Stable machine-readable reason, `area.reason` in snake case. The UI translates it; the English message is only for logs and API users.</param>
public sealed class ConflictException(string message, string? code = null) : AppException(message)
{
    public string? Code { get; } = code;
}
public sealed class ForbiddenException(string message = "Forbidden.") : AppException(message);
/// <summary>The provider is unreachable, timed out or returned garbage. Details stay out of the response.</summary>
public sealed class AiUnavailableException(string message = "AI provider is unavailable.") : AppException(message);

public sealed class ValidationFailedException(IReadOnlyDictionary<string, string[]> errors) : AppException("Validation failed.")
{
    public IReadOnlyDictionary<string, string[]> Errors { get; } = errors;
}

public sealed class Validator
{
    private readonly Dictionary<string, List<string>> _errors = [];

    public Validator Check(bool ok, string field, string message)
    {
        if (!ok) { if (!_errors.TryGetValue(field, out var l)) _errors[field] = l = []; l.Add(message); }
        return this;
    }

    public Validator Required(string? value, string field, int max = 200) =>
        Check(!string.IsNullOrWhiteSpace(value), field, "Required.")
            .Check(value is null || value.Length <= max, field, $"Max length is {max}.");

    public Validator Optional(string? value, string field, int max) =>
        Check(value is null || value.Length <= max, field, $"Max length is {max}.");

    public void ThrowIfInvalid()
    {
        if (_errors.Count > 0)
            throw new ValidationFailedException(_errors.ToDictionary(kv => kv.Key, kv => kv.Value.ToArray()));
    }
}
