using Dentalis.Domain.Clinical.Specialty;

namespace Dentalis.Application.Clinical;

/// <summary>Plain arithmetic over probing data. It deliberately yields no diagnosis, stage or grade.</summary>
public sealed record PerioTotals(
    int TeethPresent, int SitesProbed, int BleedingSites, int PlaqueSites, int SuppurationSites,
    decimal? BleedingPercent, decimal? PlaquePercent, decimal? MeanDepth, decimal? MeanAttachmentLevel,
    int SitesDepth4, int SitesDepth6);

/// <summary>Change of one probing depth; negative means shallower than before.</summary>
public sealed record PerioSiteChange(int Tooth, int Site, int Delta);

public sealed record PerioComparison(int ComparedSites, int ImprovedSites, int WorsenedSites, IReadOnlyList<PerioSiteChange> Changes);

public static class PerioCalculator
{
    public static int? AttachmentLevel(PerioSite site) =>
        site is { Depth: { } depth, Recession: { } recession } ? depth + recession : null;

    /// <summary>Only probed sites of present teeth count, so percentages share one denominator.</summary>
    public static PerioTotals Totals(IReadOnlyList<PerioTooth> teeth)
    {
        var present = teeth.Where(t => !t.Missing).ToList();
        var probed = present.SelectMany(t => t.Sites).Where(s => s.Depth is not null).ToList();
        var attachment = probed.Select(AttachmentLevel).OfType<int>().ToList();
        var bleeding = probed.Count(s => s.Bleeding);
        var plaque = probed.Count(s => s.Plaque);
        return new PerioTotals(
            present.Count(t => t.Sites.Any(s => s.Depth is not null)),
            probed.Count,
            bleeding,
            plaque,
            probed.Count(s => s.Suppuration),
            Ratio(bleeding * 100, probed.Count),
            Ratio(plaque * 100, probed.Count),
            Ratio(probed.Sum(s => s.Depth!.Value), probed.Count),
            Ratio(attachment.Sum(), attachment.Count),
            probed.Count(s => s.Depth >= 4),
            probed.Count(s => s.Depth >= 6));
    }

    /// <summary>Compares the sites probed in both examinations.</summary>
    public static PerioComparison Compare(IReadOnlyList<PerioTooth> previous, IReadOnlyList<PerioTooth> current)
    {
        var before = previous.Where(t => !t.Missing).ToDictionary(t => t.Tooth);
        var changes = new List<PerioSiteChange>();
        var compared = 0;
        foreach (var tooth in current.Where(t => !t.Missing).OrderBy(t => t.Tooth))
        {
            // An implant that replaced a tooth is not comparable with that tooth.
            if (!before.TryGetValue(tooth.Tooth, out var old) || old.Implant != tooth.Implant) continue;
            for (var i = 0; i < Math.Min(old.Sites.Count, tooth.Sites.Count); i++)
            {
                if (old.Sites[i].Depth is not { } was || tooth.Sites[i].Depth is not { } now) continue;
                compared++;
                if (now != was) changes.Add(new PerioSiteChange(tooth.Tooth, i, now - was));
            }
        }
        return new PerioComparison(compared, changes.Count(c => c.Delta < 0), changes.Count(c => c.Delta > 0), changes);
    }

    private static decimal? Ratio(int sum, int count) =>
        count == 0 ? null : Math.Round((decimal)sum / count, 1, MidpointRounding.AwayFromZero);
}
