using Dentalis.Domain.Common;

namespace Dentalis.Domain.Patients;

public enum Sex { Unspecified = 0, Male = 1, Female = 2 }

public sealed class Patient : Entity, ITenantOwned
{
    public Guid OrganizationId { get; set; }
    public Guid ClinicId { get; set; }
    /// <summary>Human-friendly number assigned by the database sequence.</summary>
    public long Number { get; private set; }
    public required string LastName { get; set; }
    public required string FirstName { get; set; }
    public string? MiddleName { get; set; }
    public DateOnly? BirthDate { get; set; }
    public Sex Sex { get; set; }
    public string? Phone { get; set; }
    public string? Email { get; set; }
    public string? Address { get; set; }
    /// <summary>Administrative note only. Clinical data lives in the Clinical module.</summary>
    public string? Note { get; set; }
    public bool IsArchived { get; set; }
    /// <summary>Set while this card is merged into another one. The card stays archived; reads are led to the main card.</summary>
    public Guid? MergedIntoId { get; set; }
    /// <summary>Normalized lowercase name + phone digits used for trigram search.</summary>
    public string SearchText { get; private set; } = string.Empty;

    public void RefreshSearchText() =>
        SearchText = PatientSearch.Build(LastName, FirstName, MiddleName, Phone);
}

public static class PatientSearch
{
    public static string NormalizePhone(string? phone)
    {
        if (string.IsNullOrWhiteSpace(phone)) return string.Empty;
        var digits = new string(phone.Where(char.IsDigit).ToArray());
        return digits;
    }

    public static string Build(string last, string first, string? middle, string? phone) =>
        string.Join(' ', new[] { last, first, middle, NormalizePhone(phone) }
            .Where(s => !string.IsNullOrWhiteSpace(s)))
            .ToLowerInvariant().Replace('ё', 'е');

    public static string NormalizeQuery(string q) => q.Trim().ToLowerInvariant().Replace('ё', 'е');
}
