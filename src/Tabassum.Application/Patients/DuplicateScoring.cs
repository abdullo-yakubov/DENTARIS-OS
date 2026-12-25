using System.Text;
using Tabassum.Domain.Patients;

namespace Tabassum.Application.Patients;

public sealed record DuplicateSubject(string LastName, string FirstName, string? MiddleName, DateOnly? BirthDate, string? Phone, Sex Sex);

/// <param name="Code">Stable reason code, translated by the UI.</param>
public sealed record DuplicateReason(string Code, int Points);

public sealed record DuplicateScore(int Score, IReadOnlyList<DuplicateReason> Reasons);

/// <summary>
/// Explainable, deterministic likeness of two patient cards. It only ranks candidates for a person to check; nothing is ever
/// merged automatically. <see cref="Fold"/> must stay in step with the SQL folding used to build blocking keys.
/// </summary>
public static class DuplicateScoring
{
    /// <summary>Pairs scoring at least this much are offered for review.</summary>
    public const int Threshold = 45;

    /// <summary>Lowercase letters only, with Tajik and Russian spelling variants collapsed (ӣ/и, ҷ/ч/ж/дж, ҳ/х, қ/к, ғ/г, ӯ/у, ё/е, й/и).</summary>
    public static string Fold(string? name)
    {
        if (string.IsNullOrWhiteSpace(name)) return string.Empty;
        var sb = new StringBuilder(name.Length);
        foreach (var raw in name.ToLowerInvariant())
        {
            var c = raw switch
            {
                'ӣ' or 'й' => 'и',
                'ҷ' or 'ж' => 'ч',
                'ҳ' => 'х',
                'қ' => 'к',
                'ғ' => 'г',
                'ӯ' => 'у',
                'ё' => 'е',
                'ъ' or 'ь' => '\0',
                _ => raw,
            };
            if (c != '\0' && char.IsLetter(c)) sb.Append(c);
        }
        return sb.ToString().Replace("дч", "ч");
    }

    /// <summary>1 for equal strings, 0 for nothing in common: one minus the edit distance (with transpositions) over the longer length.</summary>
    public static double Similarity(string a, string b)
    {
        if (a.Length == 0 || b.Length == 0) return 0;
        if (a == b) return 1;
        var d = new int[a.Length + 1, b.Length + 1];
        for (var i = 0; i <= a.Length; i++) d[i, 0] = i;
        for (var j = 0; j <= b.Length; j++) d[0, j] = j;
        for (var i = 1; i <= a.Length; i++)
            for (var j = 1; j <= b.Length; j++)
            {
                var cost = a[i - 1] == b[j - 1] ? 0 : 1;
                d[i, j] = Math.Min(Math.Min(d[i - 1, j] + 1, d[i, j - 1] + 1), d[i - 1, j - 1] + cost);
                if (i > 1 && j > 1 && a[i - 1] == b[j - 2] && a[i - 2] == b[j - 1]) d[i, j] = Math.Min(d[i, j], d[i - 2, j - 2] + 1);
            }
        return 1d - (double)d[a.Length, b.Length] / Math.Max(a.Length, b.Length);
    }

    public static DuplicateScore Score(DuplicateSubject a, DuplicateSubject b)
    {
        var reasons = new List<DuplicateReason>();
        void Add(string code, int points) => reasons.Add(new DuplicateReason(code, points));

        string lastA = Fold(a.LastName), firstA = Fold(a.FirstName), lastB = Fold(b.LastName), firstB = Fold(b.FirstName);
        var direct = (Last: Similarity(lastA, lastB), First: Similarity(firstA, firstB));
        var crossed = (Last: Similarity(lastA, firstB), First: Similarity(firstA, lastB));
        var swapped = crossed.Last + crossed.First > direct.Last + direct.First;
        var best = swapped ? crossed : direct;
        var min = Math.Min(best.Last, best.First);
        var average = (best.Last + best.First) / 2;

        if (min >= 1) Add("name_exact", 45);
        else if (min >= 0.6 && average >= 0.75) Add("name_similar", 30);
        else if (min < 0.5) Add("name_part_differs", -20);
        if (swapped && min >= 0.6) Add("name_swapped", 0);

        if (a.BirthDate is { } da && b.BirthDate is { } db)
        {
            if (da == db) Add("birth_date", 30);
            else if (IsNearDate(da, db)) Add("birth_date_near", 10);
            else Add("birth_date_differs", -20);
        }

        var phoneA = PhoneKey(a.Phone);
        if (phoneA.Length > 0 && phoneA == PhoneKey(b.Phone)) Add("phone", 30);

        var middleA = Fold(a.MiddleName); var middleB = Fold(b.MiddleName);
        if (middleA.Length > 0 && middleB.Length > 0)
        {
            if (Similarity(middleA, middleB) >= 0.75) Add("middle_name", 5);
            else Add("middle_name_differs", -5);
        }
        if (a.Sex != Sex.Unspecified && b.Sex != Sex.Unspecified && a.Sex != b.Sex) Add("sex_differs", -15);

        return new DuplicateScore(Math.Clamp(reasons.Sum(r => r.Points), 0, 100), reasons);
    }

    /// <summary>The last nine digits, so a number written with and without the country code is the same number.</summary>
    public static string PhoneKey(string? phone)
    {
        var digits = PatientSearch.NormalizePhone(phone);
        if (digits.Length < 7) return string.Empty;
        return digits.Length > 9 ? digits[^9..] : digits;
    }

    /// <summary>Typical entry mistakes: day and month swapped, or a single wrong digit.</summary>
    private static bool IsNearDate(DateOnly a, DateOnly b)
    {
        if (a.Year == b.Year && a.Day == b.Month && a.Month == b.Day) return true;
        var x = a.ToString("yyyyMMdd", System.Globalization.CultureInfo.InvariantCulture);
        var y = b.ToString("yyyyMMdd", System.Globalization.CultureInfo.InvariantCulture);
        return x.Where((c, i) => c != y[i]).Count() == 1;
    }
}
