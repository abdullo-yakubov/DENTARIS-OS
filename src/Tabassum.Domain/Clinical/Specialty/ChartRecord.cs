using System.Text.Json;
using Tabassum.Domain.Common;

namespace Tabassum.Domain.Clinical.Specialty;

public enum ChartState { Draft, Finalized }

/// <summary>
/// A specialty chart. A finalized record never changes; a correction is a new revision of the same series that points to
/// the revision it replaces and states who started it, when and why.
/// </summary>
public abstract class ChartRecord : Entity, ITenantOwned
{
    public Guid OrganizationId { get; set; }
    public Guid PatientId { get; private set; }
    public Guid SeriesId { get; private set; }
    public int Revision { get; private set; }
    public Guid? PreviousVersionId { get; private set; }
    public ChartState State { get; private set; }
    public Guid AuthorId { get; private set; }
    public string? CorrectionReason { get; private set; }
    public Guid? FinalizedById { get; private set; }
    public DateTimeOffset? FinalizedAt { get; private set; }

    protected void Start(Guid patientId, Guid authorId)
    {
        PatientId = patientId;
        AuthorId = authorId;
        SeriesId = Id;
        Revision = 1;
    }

    protected void Continue(ChartRecord previous, Guid authorId, string reason)
    {
        if (previous.State != ChartState.Finalized)
            throw new InvalidOperationException("Only a finalized record can be corrected.");
        var text = reason?.Trim() ?? "";
        if (text.Length is 0 or > 500)
            throw new ArgumentException("A correction reason of up to 500 characters is required.", "reason");
        PatientId = previous.PatientId;
        SeriesId = previous.SeriesId;
        Revision = previous.Revision + 1;
        PreviousVersionId = previous.Id;
        AuthorId = authorId;
        CorrectionReason = text;
    }

    protected void EnsureDraft()
    {
        if (State != ChartState.Draft) throw new InvalidOperationException("A finalized record cannot be changed.");
    }

    public void Lock(Guid userId, DateTimeOffset now)
    {
        EnsureDraft();
        EnsureComplete();
        State = ChartState.Finalized;
        FinalizedById = userId;
        FinalizedAt = now;
    }

    /// <summary>Throws InvalidOperationException when the record is not complete enough to be finalized.</summary>
    protected virtual void EnsureComplete() { }
}

/// <summary>Shared input rules of the specialty charts.</summary>
public static class ChartInput
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public static string Write<T>(IReadOnlyList<T> items) => JsonSerializer.Serialize(items, Json);
    public static IReadOnlyList<T> Read<T>(string json) => JsonSerializer.Deserialize<List<T>>(json, Json) ?? [];

    public static string? Text(string? value, int max, string field)
    {
        var text = value?.Trim();
        if (string.IsNullOrEmpty(text)) return null;
        if (text.Length > max) throw new ArgumentException($"At most {max} characters.", field);
        return text;
    }

    public static string RequiredText(string? value, int max, string field) =>
        Text(value, max, field) ?? throw new ArgumentException("Required.", field);

    public static void Range(decimal? value, decimal min, decimal max, string field)
    {
        if (value is { } v && (v < min || v > max)) throw new ArgumentException($"Must be between {min} and {max}.", field);
    }

    public static string Code(string? value, IReadOnlyList<string> allowed, string field) =>
        value is not null && allowed.Contains(value) ? value : throw new ArgumentException("Unknown value.", field);
}
