using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Terrain;

namespace HistoryEngine.World;

/// <summary>A part of the year on one piece of ground. Explicit values: part of the export format.</summary>
public enum SeasonKind
{
    Winter = 0,
    Spring = 1,
    Summer = 2,
    Autumn = 3,

    /// <summary>The few weeks when ground that has no summer is free of ice.</summary>
    Thaw = 4,

    Rains = 5,
    Dry = 6,
}

/// <param name="From">The first day of it, from 0. The part before the first one is the last one.</param>
public readonly record struct SeasonPart(int From, SeasonKind Kind);

/// <summary>
/// The seasons a place has and how long they last (#441), from its latitude, its warmth and its rain.
/// </summary>
/// <remarks>
/// <para>The quarters of the calendar are the same everywhere. These are not: winter is most of the year near the poles and some weeks
/// in a warm country. The temperature is the one <see cref="Seasons.Warmth"/> reads for a quarter, read here for a day.</para>
///
/// <para><b>Winter is when nothing grows</b>, below 5 degrees, and summer when it is warmer than 15. Each has about 60 days at the least where
/// the year has both, so that a warm country still has a cooler time to call winter. Where the warmest day stays under 10 degrees,
/// which is about where trees stop, there is no summer but a thaw.</para>
///
/// <para><b>In the tropics the rains follow the sun</b>, a month behind it. Close to the equator it passes twice, further out once.
/// The rain of the year decides how wide the belt is, and so how long the rains last. This only shares out the rain of the year:
/// <see cref="Region.Rainfall"/> does not change.</para>
/// </remarks>
public sealed class LocalYear
{
    private const double Growing = 5.0, Warm = 15.0, Trees = 10.0;

    /// <summary>The least part of the wave, which runs from -1 to 1, that a winter or a summer has: 60 days of 360.</summary>
    private const double Least = 1.0 / 3.0;

    /// <summary>How far north and south of the equator the sun stands overhead, in degrees.</summary>
    private const double Tropic = 23.5;

    /// <summary>Below this much rain in a year, no part of it is a rainy season.</summary>
    private const double Desert = 0.12;

    /// <summary>A rainy or a dry spell shorter than this part of the year is not a season.</summary>
    private const int Shortest = 18;

    private readonly SeasonKind[] _days;
    private readonly double[] _warmth;

    private LocalYear(SeasonKind[] days, double[] warmth)
    {
        _days = days;
        _warmth = warmth;
        var parts = new List<SeasonPart>();
        for (int day = 0; day < days.Length; day++)
        {
            if (days[day] != days[(day + days.Length - 1) % days.Length]) parts.Add(new SeasonPart(day, days[day]));
        }

        if (parts.Count == 0) parts.Add(new SeasonPart(0, days[0]));
        Parts = parts;
    }

    /// <summary>In the order of the calendar. A single one when the year is the same all through.</summary>
    public IReadOnlyList<SeasonPart> Parts { get; }

    public SeasonKind On(int day) => _days[day % _days.Length];

    public double WarmthOn(int day) => _warmth[day % _warmth.Length];

    /// <summary>How many days of the year are of a kind.</summary>
    public int Days(SeasonKind kind) => _days.Count(one => one == kind);

    /// <summary>
    /// How many days of a stretch an army or settlers can cross this ground: not frozen, and not under seasonal rain.
    /// </summary>
    /// <remarks>Where it rains all year, people have learned to travel in it.</remarks>
    public int OpenDays(int from, int length)
    {
        int open = 0;
        for (int day = from; day < from + length; day++)
        {
            if (WarmthOn(day) >= Seasons.CampaignFloor && (On(day) != SeasonKind.Rains || Parts.Count == 1)) open++;
        }

        return open;
    }

    public static LocalYear Of(Region region, int daysPerYear, int worldSize, LatitudeSpan? latitudes = null)
    {
        double far = Seasons.FromEquator(region, worldSize, latitudes);
        double side = Seasons.IsNorthern(region, worldSize, latitudes) ? 1.0 : -1.0;
        double swing = Seasons.PolarSwing * far;
        var warmth = new double[daysPerYear];
        var days = new SeasonKind[daysPerYear];
        for (int day = 0; day < daysPerYear; day++) warmth[day] = region.Temperature + (swing * Wave(day, daysPerYear) * side);

        if (far < Seasons.TropicBand)
        {
            // The sun's own latitude, against the ground's.
            double ground = 90.0 * far * side, belt = DetMath.Lerp(4.0, 46.0, region.Rainfall);
            int behind = daysPerYear / 12;
            for (int day = 0; day < daysPerYear; day++)
            {
                double sun = Tropic * Wave(day + daysPerYear - behind, daysPerYear);
                days[day] = region.Rainfall >= Desert && Math.Abs(sun - ground) < belt ? SeasonKind.Rains : SeasonKind.Dry;
            }

            Smooth(days, daysPerYear / Shortest);
            return new LocalYear(days, warmth);
        }

        double warmest = region.Temperature + swing;
        double winter = (Growing - region.Temperature) / swing, summer = (Warm - region.Temperature) / swing;
        if (warmest >= Trees)
        {
            winter = Math.Max(winter, Least - 1.0);
            summer = Math.Max(Math.Min(summer, 1.0 - Least), winter + Least);
        }

        for (int day = 0; day < daysPerYear; day++)
        {
            double wave = Wave(day, daysPerYear) * side;
            days[day] = wave < winter ? SeasonKind.Winter
                : warmest < Trees ? SeasonKind.Thaw
                : wave > summer ? SeasonKind.Summer
                : (day < daysPerYear / 2) == (side > 0) ? SeasonKind.Spring
                : SeasonKind.Autumn;
        }

        return new LocalYear(days, warmth);
    }

    /// <summary>From -1 at midwinter in the north, on the first day, to 1 half a year later.</summary>
    private static double Wave(int day, int daysPerYear) =>
        1.0 - (4.0 * Math.Abs(((double)(day % daysPerYear) / daysPerYear) - 0.5));

    /// <summary>Gives a spell too short to be a season to what is around it.</summary>
    private static void Smooth(SeasonKind[] days, int least)
    {
        int count = days.Length;
        for (int start = 0; start < count; start++)
        {
            SeasonKind kind = days[start], before = days[(start + count - 1) % count];
            if (kind == before) continue;
            int length = 1;
            while (length < count && days[(start + length) % count] == kind) length++;
            if (length >= least) continue;
            for (int i = 0; i < length; i++) days[(start + i) % count] = before;
        }
    }
}
