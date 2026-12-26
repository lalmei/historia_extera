using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.World;

namespace HistoryEngine.Serialization;

/// <summary>What a place was built of.</summary>
public enum BuildingMaterial
{
    Timber = 0,
    Earth = 1,
    Stone = 2,
}

/// <summary>A part of a place that outlives its people.</summary>
public enum RemainKind
{
    Houses = 0,
    Walls = 1,

    /// <summary>The strong house of a seat of government or of a garrison town.</summary>
    Keep = 2,
    Temple = 3,

    /// <summary>The building of a library or a university.</summary>
    Letters = 4,
    Quay = 5,
    Mine = 6,
    Well = 7,
    Cellars = 8,
    Graves = 9,
}

/// <summary>How much of something is left. The viewer works out the same from <see cref="ExportRemain"/>.</summary>
public enum RemainState
{
    /// <summary>It stands, empty.</summary>
    Whole = 0,

    /// <summary>Roofless, with gaps.</summary>
    Broken = 1,

    /// <summary>Lines on the ground.</summary>
    Footings = 2,

    /// <summary>A rise in the ground, or a hollow.</summary>
    Mound = 3,
}

/// <summary>One part of a place and how it wears away.</summary>
/// <param name="Of">The holy site or the house of letters it is, where the history names one.</param>
/// <param name="EventId">The event that says the place had it, where one does.</param>
/// <param name="Since">The first year nobody mended it.</param>
/// <param name="Worn">How much was already gone in that year, from 0 to 1.</param>
/// <param name="Lasts">Years from whole to a mound, in the weather of the place.</param>
/// <param name="State">What is left in the last year of the history.</param>
public sealed record ExportRemain(
    RemainKind Kind, BuildingMaterial Material, EntityId? Of, int? EventId, int Since, double Worn, int Lasts, RemainState State);

/// <summary>What is left of the places nobody keeps any more. It reads the finished history and draws nothing.</summary>
internal sealed class Remains
{
    /// <summary>Shares of the wear at which a thing is broken, down to its footings, and gone.</summary>
    internal const double BrokenAt = 0.2, FootingsAt = 0.55;

    /// <summary>How much of a building is gone on the morning after the world has ended.</summary>
    private const double Shattered = 0.25;

    private readonly WorldState _world;
    private readonly List<HistoryEvent>[] _told;

    public Remains(WorldState world)
    {
        _world = world;
        _told = new List<HistoryEvent>[world.Settlements.Count];
        for (int i = 0; i < _told.Length; i++) _told[i] = new List<HistoryEvent>();
        foreach (HistoryEvent entry in world.Chronicle.Events)
        {
            switch (entry.Kind)
            {
                case EventKind.SettlementPromoted:
                case EventKind.SettlementDeclined:
                case EventKind.SettlementAbandoned:
                case EventKind.SettlementFortified:
                case EventKind.SettlementSacked:
                case EventKind.SettlementFamine:
                case EventKind.PlagueBegan:
                case EventKind.PlagueSpread:
                case EventKind.DisasterStruck:
                case EventKind.PracticeLost:
                case EventKind.TownBurned:
                case EventKind.FieldsWornOut:
                case EventKind.MineWorkedOut:
                case EventKind.SeamFound:
                    Keep(entry.Subject, entry);
                    break;
                case EventKind.CapitalMoved:
                case EventKind.CivilizationFounded:
                case EventKind.WorkRaised:
                case EventKind.HouseOfLettersLost:
                case EventKind.FigureOutlived:
                    Keep(entry.Location, entry);
                    break;
                case EventKind.TradeRouteClosed:
                    TradeRoute route = world.TradeRoutes[entry.Subject];
                    Keep(route.SettlementAId, entry);
                    Keep(route.SettlementBId, entry);
                    break;
                case EventKind.WorldEnded:
                    Ended = entry;
                    break;
            }
        }

        void Keep(EntityId town, HistoryEvent entry)
        {
            if (world.Settlements.Contains(town)) _told[town.Index].Add(entry);
        }
    }

    /// <summary>The day the author ended the world, if he did.</summary>
    public HistoryEvent? Ended { get; }

    /// <summary>What the chronicle tells of a town that matters to its ruin, in order.</summary>
    public IReadOnlyList<HistoryEvent> Told(Settlement town) => _told[town.Id.Index];

    /// <summary>What a town that was given up leaves, from what the history says it had.</summary>
    public List<ExportRemain> OfTown(Settlement town)
    {
        int left = town.AbandonedYear!.Value;
        double worn = town.EndedWithWorld ? Shattered : 0.0;
        Region region = _world.Regions[town.RegionId];
        BuildingMaterial houses = HousesIn(region), great = Crafts.HasStone(region) ? BuildingMaterial.Stone : houses;
        var parts = new List<ExportRemain>
        {
            Part(RemainKind.Houses, houses, region, left, worn),
        };

        HistoryEvent? raised = null, fell = null, seat = null, market = null;
        foreach (HistoryEvent entry in Told(town))
        {
            if (entry.Kind == EventKind.SettlementFortified) (raised, fell) = (entry, null);
            else if (entry.Kind == EventKind.SettlementSacked) fell = entry;
            else if (entry.Kind == EventKind.DisasterStruck && entry.DataValue("kind") is "an earthquake" or "an eruption") fell ??= entry;
            else if (entry.Kind is EventKind.CapitalMoved or EventKind.CivilizationFounded) seat ??= entry;
            else if (entry.Kind == EventKind.SettlementPromoted && entry.DataValue("tier") is "town" or "city") market ??= entry;
        }

        // A wall of earth where there is no stone.
        BuildingMaterial wall = great == BuildingMaterial.Stone ? great : BuildingMaterial.Earth;
        if (town.IsFortified) parts.Add(Part(RemainKind.Walls, wall, region, left, worn, raised));
        else if (raised is not null) parts.Add(Part(RemainKind.Walls, wall, region, (fell ?? raised).Year, 0.35, raised));

        if (seat is not null || town.IsCapital || town.Specialization == SettlementSpecialization.Military)
        {
            parts.Add(Part(RemainKind.Keep, great, region, left, worn, seat));
        }

        foreach (HolySite site in _world.HolySites)
        {
            if (site.SettlementId == town.Id) parts.Add(OfSite(site, left, worn));
        }

        foreach (HouseOfLetters house in _world.HousesOfLetters)
        {
            if (house.SettlementId == town.Id && IsLost(house)) parts.Add(OfHouse(house));
        }

        if (town.Specialization is SettlementSpecialization.Fishing or SettlementSpecialization.Trade && IsPort(town))
        {
            parts.Add(Part(RemainKind.Quay, BuildingMaterial.Timber, region, left, worn));
        }

        if (town.Specialization == SettlementSpecialization.Mining) parts.Add(Part(RemainKind.Mine, BuildingMaterial.Stone, region, left, 0.0));
        if (market is not null || SettlementTiers.ForPopulation(town.PeakPopulation) >= SettlementTier.Town)
        {
            parts.Add(Part(RemainKind.Well, BuildingMaterial.Stone, region, left, 0.0, market));
            parts.Add(Part(RemainKind.Cellars, BuildingMaterial.Stone, region, left, 0.0, market));
        }

        parts.Add(Part(RemainKind.Graves, BuildingMaterial.Earth, region, left, 0.0));
        return parts;
    }

    /// <summary>A holy place that nobody keeps from a year on. What it is built of comes from its tradition.</summary>
    public ExportRemain OfSite(HolySite site, int since, double worn) =>
        Part(RemainKind.Temple, MaterialOf(site.Description.Tradition), _world.Regions[site.RegionId], since, worn, of: site.Id);

    /// <summary>The building of a library or a university that is no more.</summary>
    public ExportRemain OfHouse(HouseOfLetters house) =>
        Part(RemainKind.Letters, MaterialOf(house.Description.Tradition), _world.Regions[house.RegionId], house.EndYear!.Value,
            house.Ending == HouseOfLettersEnd.Destroyed ? 0.35 : 0.0, of: house.Id);

    /// <summary>Whether a library or a university is gone and no other was founded in its place.</summary>
    public bool IsLost(HouseOfLetters house)
    {
        if (house.IsStanding || house.Ending == HouseOfLettersEnd.Raised) return false;
        foreach (HouseOfLetters later in _world.HousesOfLetters)
        {
            if (later.FormerId == house.Id) return false;
        }

        return true;
    }

    public static bool IsPort(Settlement town) =>
        town.Site is SiteCharacter.Coastal or SiteCharacter.Harbour or SiteCharacter.Estuary;

    public static BuildingMaterial HousesIn(Region region) =>
        Crafts.HasTimber(region) ? BuildingMaterial.Timber : Crafts.HasStone(region) ? BuildingMaterial.Stone : BuildingMaterial.Earth;

    private static BuildingMaterial MaterialOf(SacredTradition tradition) => tradition switch
    {
        SacredTradition.Classical => BuildingMaterial.Stone,
        SacredTradition.Steppe => BuildingMaterial.Earth,
        _ => BuildingMaterial.Timber,
    };

    private ExportRemain Part(
        RemainKind kind, BuildingMaterial material, Region region, int since, double worn, HistoryEvent? said = null, EntityId? of = null)
    {
        int lasts = Math.Max(5, (int)Math.Round(YearsOf(kind, material) * Weather(region.Biome, material)));
        return new ExportRemain(kind, material, of, said?.Id, since, worn, lasts, StateAt(worn, since, lasts, _world.EndYear));
    }

    /// <summary>What is left in a year. The viewer has the same rule in <c>features/decay.ts</c>.</summary>
    internal static RemainState StateAt(double worn, int since, int lasts, int year)
    {
        double gone = worn + (Math.Max(0, year - since) / (double)lasts);
        return gone < BrokenAt ? RemainState.Whole
            : gone < FootingsAt ? RemainState.Broken
            : gone < 1.0 ? RemainState.Footings
            : RemainState.Mound;
    }

    /// <summary>Years from whole to a mound in a mild and rainy country.</summary>
    private static int YearsOf(RemainKind kind, BuildingMaterial material) => kind switch
    {
        RemainKind.Houses => material switch { BuildingMaterial.Timber => 60, BuildingMaterial.Earth => 90, _ => 300 },
        RemainKind.Walls => material == BuildingMaterial.Stone ? 1200 : 450,
        RemainKind.Quay => 40,
        RemainKind.Well => 500,
        RemainKind.Cellars => 800,
        RemainKind.Graves => 1500,
        RemainKind.Mine => 2000,
        _ => material switch { BuildingMaterial.Timber => 120, BuildingMaterial.Earth => 200, _ => 900 },
    };

    /// <summary>How much longer than that things last in a country. Dry and frozen ground keep; heat and wet do not.</summary>
    internal static double Weather(Biome biome, BuildingMaterial material)
    {
        double keeps = biome switch
        {
            Biome.Desert => 2.5,
            Biome.Glacier => 2.5,
            Biome.Tundra => 2.0,
            Biome.Steppe => 1.6,
            Biome.Taiga => 1.3,
            Biome.Alpine => 1.3,
            Biome.Savanna => 1.1,
            Biome.Wetland => 0.7,
            Biome.TropicalForest => 0.5,
            _ => 1.0,
        };

        // Stone minds the weather less.
        return material == BuildingMaterial.Stone ? 1.0 + ((keeps - 1.0) * 0.4) : keeps;
    }
}
