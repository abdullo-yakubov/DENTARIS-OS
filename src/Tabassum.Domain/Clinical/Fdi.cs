namespace Tabassum.Domain.Clinical;

public enum Dentition { Permanent = 0, Primary = 1 }

/// <summary>Tooth surfaces. <see cref="Occlusal"/> also denotes the incisal edge of anterior teeth.</summary>
[Flags]
public enum ToothSurface { None = 0, Mesial = 1, Distal = 2, Occlusal = 4, Buccal = 8, Lingual = 16 }

/// <summary>FDI two-digit notation: permanent 11-18/21-28/31-38/41-48, primary 51-55/61-65/71-75/81-85.</summary>
public static class Fdi
{
    public static bool IsValid(int tooth)
    {
        var quadrant = tooth / 10;
        var position = tooth % 10;
        return quadrant switch
        {
            >= 1 and <= 4 => position is >= 1 and <= 8,
            >= 5 and <= 8 => position is >= 1 and <= 5,
            _ => false,
        };
    }

    public static Dentition DentitionOf(int tooth)
    {
        Require(tooth);
        return tooth / 10 >= 5 ? Dentition.Primary : Dentition.Permanent;
    }

    /// <summary>1-4 for the permanent dentition; 5-8 map to the matching primary quadrant 1-4.</summary>
    public static int Quadrant(int tooth) { Require(tooth); var q = tooth / 10; return q >= 5 ? q - 4 : q; }

    public static bool IsUpper(int tooth) => Quadrant(tooth) is 1 or 2;

    /// <summary>Incisors and canines (positions 1-3 in both dentitions) have an incisal edge, no occlusal table.</summary>
    public static bool IsAnterior(int tooth) { Require(tooth); return tooth % 10 <= 3; }

    /// <summary>All 32 permanent teeth, or all 20 primary teeth, in chart order (upper right to lower left).</summary>
    public static IReadOnlyList<int> All(Dentition dentition) =>
        (dentition == Dentition.Permanent
            ? new[] { 1, 2, 3, 4 }.SelectMany(q => Enumerable.Range(1, 8).Select(p => q * 10 + p))
            : new[] { 5, 6, 7, 8 }.SelectMany(q => Enumerable.Range(1, 5).Select(p => q * 10 + p))).ToList();

    public static string FormatSurfaces(ToothSurface s)
    {
        var parts = new List<char>(5);
        if (s.HasFlag(ToothSurface.Mesial)) parts.Add('M');
        if (s.HasFlag(ToothSurface.Occlusal)) parts.Add('O');
        if (s.HasFlag(ToothSurface.Distal)) parts.Add('D');
        if (s.HasFlag(ToothSurface.Buccal)) parts.Add('B');
        if (s.HasFlag(ToothSurface.Lingual)) parts.Add('L');
        return new string(parts.ToArray());
    }

    public static bool TryParseSurfaces(string? text, out ToothSurface surfaces)
    {
        surfaces = ToothSurface.None;
        if (string.IsNullOrEmpty(text)) return true;
        foreach (var c in text.ToUpperInvariant())
        {
            surfaces |= c switch
            {
                'M' => ToothSurface.Mesial, 'D' => ToothSurface.Distal, 'O' => ToothSurface.Occlusal,
                'I' => ToothSurface.Occlusal, 'B' => ToothSurface.Buccal, 'F' => ToothSurface.Buccal,
                'L' => ToothSurface.Lingual, 'P' => ToothSurface.Lingual,
                _ => (ToothSurface)(-1),
            };
            if (surfaces < 0) { surfaces = ToothSurface.None; return false; }
        }
        return true;
    }

    private static void Require(int tooth)
    {
        if (!IsValid(tooth)) throw new ArgumentOutOfRangeException(nameof(tooth), tooth, "Not a valid FDI tooth number.");
    }
}
