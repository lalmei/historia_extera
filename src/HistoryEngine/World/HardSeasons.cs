using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Terrain;

namespace HistoryEngine.World;

/// <summary>What spoiled a harvest. Explicit values: part of the export format.</summary>
public enum Spoiler
{
    /// <summary>A frost after the seed was up.</summary>
    Frost = 0,

    /// <summary>Rain that rotted it in the field.</summary>
    Rain = 1,

    Drought = 2,
}

/// <summary>When the year turns on a piece of ground, in quarters of the calendar from 0.</summary>
/// <param name="Harvest">The quarter the crops are brought in.</param>
/// <param name="Hungry">The one before it, when the stores are at their lowest.</param>
/// <param name="Winter">The coldest one, or null where no winter kills.</param>
/// <param name="Coldness">How deadly a winter can be here, from nothing to one.</param>
/// <param name="Open">For each quarter, the share of its days on which roads and seas can be used.</param>
public sealed record SeasonPlace(int Harvest, int Hungry, int? Winter, double Coldness, IReadOnlyList<double> Open)
{
    /// <summary>The mean of <see cref="Open"/>.</summary>
    public double OpenYear { get; } = Open.Sum() / Math.Max(1, Open.Count);

    internal static SeasonPlace Of(Region region, WorldConfig config)
    {
        Calendar calendar = config.Calendar;
        int length = calendar.DaysPerSeason, quarters = calendar.SeasonsPerYear;
        LocalYear local = LocalYear.Of(region, calendar.DaysPerYear, config.WorldSize, config.Latitudes);

        double coldest = double.MaxValue;
        int winter = 0;
        double least = double.MaxValue;
        var open = new double[quarters];
        for (int quarter = 0; quarter < quarters; quarter++)
        {
            double sum = 0.0;
            for (int day = quarter * length; day < (quarter + 1) * length; day++)
            {
                double warmth = local.WarmthOn(day);
                sum += warmth;
                coldest = Math.Min(coldest, warmth);
            }

            if (sum < least) (least, winter) = (sum, quarter);
            open[quarter] = local.OpenDays(quarter * length, length) / (double)length;
        }

        // The crops ripen as the summer, the thaw or the rains end. Where nothing ends, the third quarter is as good as any.
        int harvest = Math.Min(2, quarters - 1);
        for (int i = 0; i < local.Parts.Count && local.Parts.Count > 1; i++)
        {
            if (local.Parts[i].Kind is not (SeasonKind.Summer or SeasonKind.Thaw or SeasonKind.Rains)) continue;
            int end = local.Parts[(i + 1) % local.Parts.Count].From;
            harvest = ((end + calendar.DaysPerYear - 1) % calendar.DaysPerYear) / length;
            break;
        }

        double cold = DetMath.InverseLerp(HardSeasons.MildWinter, HardSeasons.DeadlyWinter, coldest);
        return new SeasonPlace(harvest, (harvest + quarters - 1) % quarters, cold > 0.0 ? winter : null, cold, open);
    }
}

/// <summary>The stores of one town, and what its bad seasons cost.</summary>
public sealed class TownStores
{
    /// <summary>Food put by, in shares of a year's need.</summary>
    public double Filled { get; internal set; }

    /// <summary>People the last failed harvest will cost when the stores run out.</summary>
    public int Owed { get; internal set; }

    /// <summary>The harvest that did it, from 0 to 1.</summary>
    public double OwedFor { get; internal set; } = 1.0;

    /// <summary>What was left in the field while the men were at war, off the next year's food.</summary>
    public double Uncut { get; internal set; }

    /// <summary>Who ruled it last, so that a new realm knows what its people knew.</summary>
    public EntityId RealmId { get; internal set; } = EntityId.None;

    public int HungerDead { get; internal set; }

    public int WinterDead { get; internal set; }

    /// <summary>People a failed harvest would have cost without the stores.</summary>
    public int Saved { get; internal set; }
}

/// <summary>What a realm has learned about getting through a year.</summary>
public sealed class RealmStores
{
    /// <summary>From nothing to one. It makes stores larger and winters less deadly.</summary>
    public double Readiness { get; internal set; }

    /// <summary>Years in which hunger or cold killed among its people.</summary>
    public int HardYears { get; internal set; }

    public int LastHardYear { get; internal set; } = int.MinValue;

    /// <summary>The years it reached each of <see cref="HardSeasons.Stages"/>, in order.</summary>
    public List<int> Reached { get; } = new();
}

/// <summary>A bad season that fell on a realm.</summary>
/// <param name="Cause">What spoiled its harvest, or null for a hard winter.</param>
/// <param name="Towns">Towns that lost people to it.</param>
public sealed record BadSeason(int Year, EntityId RealmId, Spoiler? Cause, int Towns, int Dead);

/// <summary>
/// Harvests that fail for a reason, hunger before the next one, and winters that kill (#440, step 3).
/// Runs only with <see cref="WorldFeatures.HardSeasons"/>.
/// </summary>
/// <remarks>
/// <para><b>The same dead, at another time.</b> The yearly step still decides what a failed harvest costs a town, from the same
/// weather. With this feature the dead wait for the quarter before the next harvest, and the stores are eaten first.</para>
/// <para><b>One setting for how hard it is.</b> <see cref="WorldConfig.SeasonHarshness"/> scales how deep a bad harvest cuts and what a
/// winter kills. At 100 a world loses about as many people as one without the feature.</para>
/// </remarks>
public sealed class HardSeasons
{
    /// <summary>The coldest day of the year, in degrees, above which no winter kills, and where it is at its worst.</summary>
    internal const double MildWinter = 2.0, DeadlyWinter = -18.0;

    /// <summary>What a harvest has to be for a town to put any of it by.</summary>
    private const double Enough = 0.46;

    /// <summary>Of a full country in the best year, and what the mice leave of the stores each year.</summary>
    private const double PutBy = 0.95, Kept = 0.90;

    /// <summary>Largest share of a failed harvest's dead that full stores can save.</summary>
    private const double Relief = 0.85;

    /// <summary>What the hunger costs before the stores are counted, so that a realm that knows little loses more than before.</summary>
    private const double Weight = 1.05;

    /// <summary>Side of the country one kind of weather covers, in world units.</summary>
    private const int Country = 1024;

    /// <summary>How often a hard winter comes to a country, and the most it kills in the coldest place.</summary>
    private const double HardWinter = 0.030, WinterToll = 0.045;

    /// <summary>What a town loses of a harvest when its men are at war in that quarter.</summary>
    private const double LeftInField = 0.10;

    /// <summary>How fast a realm comes to what its roads, books and memory allow, a year.</summary>
    private const double Learning = 0.02;

    /// <summary>The readiness at which the chronicle says so.</summary>
    internal static readonly double[] Stages = { 0.35, 0.60 };

    public DetMap<EntityId, TownStores> Towns { get; } = new();

    public DetMap<EntityId, RealmStores> Realms { get; } = new();

    public List<BadSeason> Bad { get; } = new();

    /// <summary>The last war in which each realm was told to have left its harvest standing.</summary>
    internal DetMap<EntityId, EntityId> ToldOf { get; } = new();

    internal static double Harsh(WorldState world) => world.Config.SeasonHarshness / 100.0;

    /// <summary>How much a town can keep.</summary>
    internal double Room(Settlement town) => 0.15 + (0.65 * ReadinessOf(town.CivilizationId));

    public double ReadinessOf(EntityId realm) => Realms.TryGetValue(realm, out RealmStores? known) ? known!.Readiness : 0.0;

    // ---- The harvest ----

    /// <summary>A bad harvest cuts as deep as the world is harsh, and less where the ground can bear what spoiled it.</summary>
    internal static double Bend(WorldState world, Region region, int year, double quality)
    {
        if (quality >= 0.5) return quality;
        bool eased = Cause(world, region, year) switch
        {
            Spoiler.Frost => region.IsCoastal,
            Spoiler.Rain => region.Ruggedness >= 0.35,
            _ => region.HasRiver,
        };
        return DetMath.Clamp01(0.5 - ((0.5 - quality) * Harsh(world) * (eased ? 0.88 : 1.04)));
    }

    /// <summary>What a bad year would do here: frost in cold country, rain in wet, drought in dry.</summary>
    /// <remarks>The same draw for a whole country, for three years, as a dry spell lasts.</remarks>
    internal static Spoiler Cause(WorldState world, Region region, int year)
    {
        double frost = world.SeasonPlaceOf(region).Winter is null ? 0.0 : DetMath.InverseLerp(16.0, 2.0, region.Temperature);
        double rain = 0.1 + DetMath.InverseLerp(0.35, 0.9, region.Rainfall);
        double drought = 0.1 + DetMath.InverseLerp(0.7, 0.1, region.Rainfall);
        double at = world.Root.Fork("spoiled-harvest", CountryOf(region)).Fork("from", year / 3).NextDouble() * (frost + rain + drought);
        return at < frost ? Spoiler.Frost : at < frost + rain ? Spoiler.Rain : Spoiler.Drought;
    }

    private static long CountryOf(Region region) => ((region.CenterZ / Country) * 4096L) + (region.CenterX / Country);

    /// <summary>The year whose harvest is eaten in the hungry quarter of this one.</summary>
    internal static int FedBy(SeasonPlace place, int year) => place.Harvest <= place.Hungry ? year : year - 1;

    /// <summary>What a town has to live on this year: a harvest, less what stood uncut.</summary>
    internal double Eaten(WorldState world, Settlement town, Region region, int year)
    {
        double quality = world.HarvestIn(region, FedBy(world.SeasonPlaceOf(region), year));
        return Towns.TryGetValue(town.Id, out TownStores? stores) ? DetMath.Clamp01(quality - stores!.Uncut) : quality;
    }

    /// <summary>The yearly step hands over the dead of a failed harvest. They die when the food runs out.</summary>
    internal void Owe(Settlement town, int lost, double harvest)
    {
        TownStores stores = Of(town);
        stores.Owed = lost;
        stores.OwedFor = harvest;
    }

    internal TownStores Of(Settlement town)
    {
        if (!Towns.TryGetValue(town.Id, out TownStores? stores)) Towns[town.Id] = stores = new TownStores { Filled = 0.08 };
        return stores!;
    }

    /// <summary>What the stores leave of a failed harvest's dead, taking from them what is eaten.</summary>
    internal int Hunger(Settlement town, TownStores stores)
    {
        double missing = Math.Max(0.05, 0.5 - stores.OwedFor);
        double eaten = Math.Min(stores.Filled, missing);
        stores.Filled -= eaten;
        int without = (int)(stores.Owed * Weight), lost = (int)(without * (1.0 - (Relief * eaten / missing)));
        stores.Saved += without - lost;
        stores.Owed = 0;
        return Math.Min(town.Population, lost);
    }

    internal void Harvest(WorldState world, Settlement town, Region region, TownStores stores, int year)
    {
        double quality = world.HarvestIn(region, year) - stores.Uncut;
        stores.Filled = Math.Min(Room(town), (stores.Filled * Kept) + (Math.Max(0.0, quality - Enough) * PutBy));
    }

    // ---- The winter ----

    /// <summary>The share of a town's people that this winter kills, which is nothing in most years.</summary>
    internal double Winter(WorldState world, Settlement town, Region region, SeasonPlace place, TownStores stores, int year)
    {
        if (place.Winter is null) return 0.0;
        IRng country = world.Root.Fork("hard-season", CountryOf(region)).Fork("on", year);
        if (!country.Chance(HardWinter)) return 0.0;

        double worst = country.NextDouble(0.45, 1.0);
        bool wood = region.Biome is Biome.Taiga or Biome.TemperateForest
            && (world.Features.Land is not { } land || !land.Countries.TryGetValue(region.Id, out Country? woods) || woods!.Woods > 0.25);
        double full = Math.Min(1.0, stores.Filled / Room(town));
        return WinterToll * worst * place.Coldness * Harsh(world)
            * (wood ? 0.8 : 1.15)
            * (1.2 - (0.45 * full))
            * (1.0 - (0.6 * ReadinessOf(town.CivilizationId)));
    }

    // ---- What a realm learns ----

    internal void Learn(WorldState world, Civilization realm)
    {
        var towns = world.ActiveSettlementsOf(realm).ToList();
        if (towns.Count == 0) return;
        if (!Realms.TryGetValue(realm.Id, out RealmStores? known))
        {
            // A realm that broke away knows what its people knew.
            known = new RealmStores();
            if (towns.Select(town => Of(town).RealmId).FirstOrDefault(id => !id.IsNone && id != realm.Id) is { IsNone: false } before
                && Realms.TryGetValue(before, out RealmStores? parent))
            {
                known.Readiness = parent!.Readiness;
                known.HardYears = parent.HardYears;
                foreach (double stage in Stages)
                {
                    if (known.Readiness >= stage) known.Reached.Add(world.Year);
                }
            }

            Realms[realm.Id] = known;
        }

        int roads = 0;
        double reading = 0.0;
        foreach (Settlement town in towns)
        {
            Of(town).RealmId = realm.Id;
            reading += town.Literacy ?? 0.0;
            if (TradeRoutes.From(world, town.Id).Any(route => route.Road is not null)) roads++;
        }

        double memory = known!.HardYears / (known.HardYears + 8.0);
        double books = DetMath.InverseLerp(0.02, 0.30, reading / towns.Count);
        double aim = (0.50 * memory) + (0.25 * roads / towns.Count) + (0.25 * books);
        known.Readiness = DetMath.Clamp01(known.Readiness + ((aim - known.Readiness) * Learning));
    }

    internal void Suffered(EntityId realm, int year)
    {
        if (!Realms.TryGetValue(realm, out RealmStores? known) || known!.LastHardYear == year) return;
        known.LastHardYear = year;
        known.HardYears++;
    }

    // ---- War, roads and seas ----

    /// <summary>An army was in the field. Those of its towns that harvest in this quarter leave part of it standing.</summary>
    /// <returns>True the first time in a war, when it is worth telling.</returns>
    internal bool LeaveInField(WorldState world, War war, Civilization realm, int quarter)
    {
        if (!realm.IsActive || !world.Settlements.Contains(realm.CapitalId)) return false;
        if (world.SeasonPlaceOf(world.Regions[world.Settlements[realm.CapitalId].RegionId]).Harvest != quarter) return false;

        foreach (Settlement town in world.ActiveSettlementsOf(realm)) Of(town).Uncut = Math.Min(0.3, LeftInField * Harsh(world));
        // Wars are numbered in order. A realm in two at once is not told of the older one again.
        if (ToldOf.TryGetValue(realm.Id, out EntityId told) && told.Index >= war.Id.Index) return false;
        ToldOf[realm.Id] = war.Id;
        return true;
    }

    /// <summary>
    /// What a route carries in a year against one that never closes. Boats and high passes wait longest.
    /// </summary>
    internal static double Passage(WorldState world, Settlement a, Settlement b, bool afloat)
    {
        Region here = world.Regions[a.RegionId], there = world.Regions[b.RegionId];
        double open = Math.Min(world.SeasonPlaceOf(here).OpenYear, world.SeasonPlaceOf(there).OpenYear);
        bool high = Math.Max(here.Ruggedness, there.Ruggedness) >= 0.5;
        return 1.05 - (0.22 * (1.0 - open) * Math.Min(2.0, Harsh(world)) * (afloat || high ? 1.0 : 0.5));
    }

    /// <summary>How readily a sickness crosses between two towns in this quarter, against the year's mean.</summary>
    internal static double Crossing(WorldState world, Settlement from, Settlement to, int quarter)
    {
        SeasonPlace here = world.SeasonPlaceOf(world.Regions[from.RegionId]), there = world.SeasonPlaceOf(world.Regions[to.RegionId]);
        double sum = 0.0;
        for (int i = 0; i < here.Open.Count; i++) sum += Math.Min(here.Open[i], there.Open[i]);
        return (0.5 + Math.Min(here.Open[quarter], there.Open[quarter])) / (0.5 + (sum / here.Open.Count));
    }
}
