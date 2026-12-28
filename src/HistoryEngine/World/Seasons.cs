using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Terrain;

namespace HistoryEngine.World;

/// <summary>
/// What time of year it is on a particular piece of ground.
/// </summary>
/// <remarks>
/// <para><b>A season is local, not global, and that is the whole reason this type exists.</b> The
/// world clock says which quarter of the year a step belongs to and nothing more. Whether that
/// quarter is a campaigning season is a property of the ground being fought over: winter in the far
/// north is high summer in the far south, and a realm on the equator has no closed season at all.
/// A global "it is winter now" would give every realm the same campaigning calendar and make the
/// clock a decoration.</para>
///
/// <para>The engine already has what this needs. A region carries its own mean
/// <see cref="Region.Temperature"/>, and its position north or south of the equator falls out of
/// <see cref="Region.CenterZ"/> against the world's size — so the seasonal swing is derived rather
/// than stored, and no terrain backend has to supply a new plane for it. A map of part of a planet
/// says which part with a <see cref="LatitudeSpan"/>; without one, it runs pole to pole.</para>
///
/// <para><b>A triangle rather than a sine.</b> The shape wanted is a smooth rise to midsummer and
/// fall back, and every closed form of that needs a transcendental on what is now a decision path.
/// A triangle is within a couple of degrees of the sine across the year, and the difference is far
/// smaller than the uncertainty in the amplitude it is being multiplied by.</para>
/// </remarks>
public static class Seasons
{
    /// <summary>
    /// How far the warmest and coldest seasons sit from a region's mean, at the poles.
    /// </summary>
    /// <remarks>
    /// The equator swings by nothing and high latitudes swing hardest, which is the asymmetry that
    /// makes a closed season a northern problem. Sixteen degrees either side of the mean is a
    /// continental temperate range — enough to close a northern winter to an army without closing
    /// a Mediterranean one.
    /// </remarks>
    internal const double PolarSwing = 16.0;

    /// <summary>
    /// The seasonal temperature of a region, in the same units as <see cref="Region.Temperature"/>.
    /// </summary>
    public static double Warmth(
        Region region, int season, int seasonsPerYear, int worldSize, LatitudeSpan? latitudes = null)
    {
        if (seasonsPerYear <= 0 || worldSize <= 0) return region.Temperature;

        double fromEquator = FromEquator(region, worldSize, latitudes);

        // Season 0 opens the year at midwinter in the north, so the wave runs -1, 0, +1, 0 across
        // four seasons. South of the equator the same step is midsummer, hence the sign.
        double phase = (double)season / seasonsPerYear;
        double wave = 1.0 - (4.0 * Math.Abs(phase - 0.5));
        double hemisphere = IsNorthern(region, worldSize, latitudes) ? 1.0 : -1.0;

        return region.Temperature + (PolarSwing * fromEquator * wave * hemisphere);
    }

    /// <summary>
    /// Below which an army does not take the field on this ground.
    /// </summary>
    /// <remarks>
    /// <para>Not a claim that fighting in the cold is impossible — armies have always managed it —
    /// but that a campaign is not <em>opened</em> in it. The number is deliberately low: it should
    /// close a northern winter and leave everything temperate and warmer open all year, so that the
    /// closed season is a fact about a few realms rather than a tax on all of them.</para>
    ///
    /// <para><b>Whoever else comes to ask this question should share the threshold rather than
    /// bring their own.</b> A settling party wants the same fact about the same ground — whether it
    /// can be crossed and camped on — and two numbers would drift apart without either ever being
    /// wrong enough to notice. Expansion is the obvious next caller, and is not one yet: making it
    /// seasonal measurably changed the settlement size distribution over long runs, which wants a
    /// calibration pass of its own rather than a rate divided by four.</para>
    /// </remarks>
    public const double CampaignFloor = 2.0;

    /// <summary>Whether an army would take the field on this ground in this season.</summary>
    public static bool Campaigning(
        Region region, int season, int seasonsPerYear, int worldSize, LatitudeSpan? latitudes = null) =>
        Warmth(region, season, seasonsPerYear, worldSize, latitudes) >= CampaignFloor;

    /// <summary>0 at the equator, 1 at either pole.</summary>
    internal static double FromEquator(Region region, int worldSize, LatitudeSpan? latitudes)
    {
        double down = (double)region.CenterZ / worldSize;
        if (latitudes is { } span) down = span.OnWholeWorld(down);

        return DetMath.Clamp01(Math.Abs(down - 0.5) * 2.0);
    }

    internal static bool IsNorthern(Region region, int worldSize, LatitudeSpan? latitudes) =>
        latitudes is { IsPoleToPole: false } span
            ? span.At((double)region.CenterZ / worldSize) > 0.0
            : region.CenterZ < worldSize / 2;

    /// <summary>
    /// Below this distance from the equator (0 to 1), the year has no winter worth the name.
    /// </summary>
    internal const double TropicBand = 0.25;

    /// <summary>
    /// The name of a quarter of the calendar on this ground: winter, spring, summer or autumn. Null in the tropics and for any
    /// calendar that is not four seasons.
    /// </summary>
    /// <remarks>
    /// For what counts by quarters, such as the date of a letter or the season of a feast: the first quarter is winter in the north
    /// and summer in the south. What the weather is like on a day is <see cref="NameOn"/>.
    /// </remarks>
    public static string? Quarter(
        Region region, int season, int seasonsPerYear, int worldSize, LatitudeSpan? latitudes = null)
    {
        if (seasonsPerYear != 4 || worldSize <= 0 || FromEquator(region, worldSize, latitudes) < TropicBand) return null;
        return (((season % 4) + (IsNorthern(region, worldSize, latitudes) ? 0 : 2)) % 4) switch
        {
            0 => "Winter",
            1 => "Spring",
            2 => "Summer",
            _ => "Autumn",
        };
    }

    /// <summary>
    /// What the people on this ground called this time of year: "spring", "the long winter", "the rains". Null where the year is the
    /// same all through and there is no season to name.
    /// </summary>
    public static string? NameOn(Region region, int day, int daysPerYear, int worldSize, LatitudeSpan? latitudes = null)
    {
        if (daysPerYear <= 0 || worldSize <= 0) return null;
        LocalYear year = LocalYear.Of(region, daysPerYear, worldSize, latitudes);
        if (year.Parts.Count == 1) return null;

        return year.On(day) switch
        {
            SeasonKind.Winter when year.Days(SeasonKind.Winter) * 2 >= daysPerYear => "the long winter",
            SeasonKind.Winter => year.WarmthOn(day) < CampaignFloor ? "the depth of winter" : "winter",
            SeasonKind.Spring => "spring",
            SeasonKind.Summer => FromEquator(region, worldSize, latitudes) >= 0.6 ? "high summer" : "summer",
            SeasonKind.Autumn => "autumn",
            SeasonKind.Thaw => "the thaw",
            SeasonKind.Rains => "the rains",
            _ => "the dry season",
        };
    }

    /// <summary>
    /// Whether armies and settlers can cross this ground in this quarter of the year.
    /// </summary>
    /// <remarks>
    /// Without <see cref="WorldFeatures.LocalSeasons"/>, <see cref="Campaigning"/>: the warmth of the quarter's first day. With it, at least half
    /// the days of the quarter have to be open in the <see cref="LocalYear"/> of the place, where the rains close the roads as the cold does.
    /// A place that rain alone would close all year is open in its best quarter.
    /// </remarks>
    public static bool Open(WorldState world, Region region, int season)
    {
        Calendar calendar = world.Config.Calendar;
        int size = world.Config.WorldSize;
        if (!world.Config.Features.HasFlag(WorldFeatures.LocalSeasons))
        {
            return Campaigning(region, season, calendar.SeasonsPerYear, size, world.Config.Latitudes);
        }

        LocalYear year = LocalYear.Of(region, calendar.DaysPerYear, size, world.Config.Latitudes);
        int length = calendar.DaysPerSeason, here = year.OpenDays(season * length, length);
        if (here * 2 >= length) return true;
        if (here == 0 || year.Days(SeasonKind.Rains) == 0) return false;
        for (int other = 0; other < calendar.SeasonsPerYear; other++)
        {
            int days = year.OpenDays(other * length, length);
            if (days * 2 >= length || days > here || (days == here && other < season)) return false;
        }

        return true;
    }

    /// <summary>
    /// The season a line written now should name for this place, or null.
    /// </summary>
    /// <param name="place">A region, or a settlement, whose region is used.</param>
    /// <param name="year">The year the line is written in. A line about another year has no day.</param>
    public static string? Phrase(WorldState world, EntityId place, int year)
    {
        if (world.Now.Year != year) return null;

        EntityId regionId = place.Kind == EntityKind.Settlement && world.Settlements.Contains(place)
            ? world.Settlements[place].RegionId
            : place;
        if (regionId.Kind != EntityKind.Region || !world.Regions.Contains(regionId)) return null;

        return NameOn(
            world.Regions[regionId], world.Now.Day, world.Config.Calendar.DaysPerYear, world.Config.WorldSize, world.Config.Latitudes);
    }

    /// <summary>Adds the local season to a line's data, when there is one to name.</summary>
    public static void Note(DetMap<string, string> data, WorldState world, EntityId place, int year)
    {
        if (Phrase(world, place, year) is { } season) data["season"] = season;
    }

    /// <summary>
    /// How many of the year's seasons this ground is open in. Zero for what never thaws.
    /// </summary>
    /// <remarks>
    /// What lets a decision keep its yearly weight while only being taken in the seasons it can be.
    /// A frontier open twice a year is offered half as many chances at twice the odds, so its
    /// realm colonises as often as a tropical one and simply does it in summer — see
    /// <c>ExpansionSystem</c> for why that is the right shape there and the wrong one for a war.
    /// </remarks>
    public static int OpenSeasons(WorldState world, Region region)
    {
        int open = 0;
        for (int season = 0; season < world.Config.Calendar.SeasonsPerYear; season++)
        {
            if (Open(world, region, season)) open++;
        }

        return open;
    }
}
