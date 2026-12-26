using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.World;

namespace HistoryEngine.Serialization;

/// <summary>What open ground turns into when nobody works it.</summary>
public enum WildGround
{
    Wood = 0,
    Grass = 1,
    Dune = 2,
    Ice = 3,
    Marsh = 4,
    Heath = 5,
}

/// <summary>An animal that comes back, and how many years after the people have gone.</summary>
public sealed record ExportReturn(string Beast, int After);

/// <summary>How the land of one biome closes over what people leave.</summary>
/// <param name="ScrubAfter">Years until the furrows of a field are hidden.</param>
/// <param name="GrownAfter">Years until the field looks like the country around it.</param>
public sealed record ExportWildLand(
    Biome Biome, WildGround Becomes, int ScrubAfter, int GrownAfter, IReadOnlyList<ExportReturn> Beasts);

/// <summary>A region where people lived and nobody does.</summary>
public sealed record ExportEmptyRegion(EntityId Id, int Since);

/// <summary>A town nobody lives in.</summary>
/// <param name="SiltsAfter">Years until its harbour is too shallow for a ship. Absent without one.</param>
/// <param name="Remains">What it leaves. Absent when the world has <c>ruins</c>, which say the same and more.</param>
public sealed record ExportEmptyTown(EntityId Id, int Since, int? SiltsAfter, IReadOnlyList<ExportRemain>? Remains);

public enum WaySurface
{
    /// <summary>Nobody made it. It is there because people walk on it.</summary>
    Path = 0,
    Track = 1,
    Paved = 2,
}

/// <summary>A way by land that no trade uses any more.</summary>
/// <param name="Id">The trade route it belonged to.</param>
/// <param name="FadesAfter">Years until it cannot be told from the ground beside it.</param>
/// <param name="BridgesFallAfter">Years until its bridges are down. Absent for a path, which has none.</param>
public sealed record ExportEmptyWay(EntityId Id, int Since, WaySurface Surface, int FadesAfter, int? BridgesFallAfter);

/// <summary>What the wild takes back after everybody has gone.</summary>
/// <remarks>
/// Only how fast each thing goes, not what it looks like in some year: the reader chooses how many years later
/// to look, and <c>viewer/src/app/features/decay.ts</c> works it out without a new run. In a world where people
/// still live, only what they have left is here.
/// </remarks>
public sealed record ExportReclaim
{
    /// <summary>The most years after the end that the figures are meant for.</summary>
    public required int MostYears { get; init; }

    public required IReadOnlyList<ExportWildLand> Lands { get; init; }

    public required IReadOnlyList<ExportEmptyRegion> Regions { get; init; }

    public required IReadOnlyList<ExportEmptyTown> Towns { get; init; }

    public required IReadOnlyList<ExportEmptyWay> Ways { get; init; }

    internal static ExportReclaim? Of(WorldState world)
    {
        var remains = new Remains(world);
        bool told = world.Config.Features.HasFlag(WorldFeatures.Ruins);
        var towns = new List<ExportEmptyTown>();
        var last = new int?[world.Regions.Count];
        var lived = new bool[world.Regions.Count];
        foreach (Settlement town in world.Settlements)
        {
            if (town.IsActive)
            {
                lived[town.RegionId.Index] = true;
                continue;
            }

            int since = town.AbandonedYear!.Value;
            last[town.RegionId.Index] = Math.Max(last[town.RegionId.Index] ?? since, since);

            // The next town on the same spot keeps the ground open and the harbour deep.
            if (LostThings.TownAt(world, town.Id) is not null) continue;
            towns.Add(new ExportEmptyTown(
                town.Id, since, Remains.IsPort(town) ? SiltsAfter(world.Regions[town.RegionId], town) : null, told ? null : remains.OfTown(town)));
        }

        var regions = new List<ExportEmptyRegion>();
        foreach (Region region in world.Regions)
        {
            if (last[region.Id.Index] is { } since && !lived[region.Id.Index] && (region.Owner.IsNone || remains.Ended is not null))
            {
                regions.Add(new ExportEmptyRegion(region.Id, since));
            }
        }

        var ways = new List<ExportEmptyWay>();
        foreach (TradeRoute route in world.TradeRoutes)
        {
            if (route.EndedYear is { } ended && (route.Road is not null || (route.Mode == TradeRouteMode.Overland && !route.IsAtSea)))
            {
                ways.Add(Way(world, route, ended));
            }
        }

        if (towns.Count == 0 && ways.Count == 0) return null;
        var lands = new List<ExportWildLand>();
        foreach (Biome biome in Enum.GetValues<Biome>())
        {
            if (biome is Biome.Ocean or Biome.Lake || !world.Regions.Any(region => region.Biome == biome)) continue;
            lands.Add(LandOf(biome));
        }

        return new ExportReclaim { MostYears = 500, Lands = lands, Regions = regions, Towns = towns, Ways = ways };
    }

    /// <summary>A deep bay fills slowly. A river brings mud to it.</summary>
    private static int SiltsAfter(Region region, Settlement town)
    {
        double years = DetMath.Lerp(120.0, 420.0, region.HarbourQuality) * (town.Site == SiteCharacter.Estuary ? 0.5 : 1.0);
        return (int)Math.Round(years / (1.0 + region.RiverAccess));
    }

    private static ExportEmptyWay Way(WorldState world, TradeRoute route, int since)
    {
        WaySurface surface = route.Road is not { } road ? WaySurface.Path : road.Grade == RoadGrade.Paved ? WaySurface.Paved : WaySurface.Track;
        Biome a = At(route.SettlementAId), b = At(route.SettlementBId);
        BuildingMaterial of = surface == WaySurface.Paved ? BuildingMaterial.Stone : BuildingMaterial.Earth;
        double keeps = (Remains.Weather(a, of) + Remains.Weather(b, of)) / 2.0;
        (int fades, int? bridges) = surface switch
        {
            WaySurface.Path => (12, (int?)null),
            WaySurface.Track => (60, 30),
            _ => (420, 220),
        };
        return new ExportEmptyWay(
            route.Id, since, surface, (int)Math.Round(fades * keeps), bridges is { } years ? (int)Math.Round(years * keeps) : null);

        Biome At(EntityId town) => world.Regions[world.Settlements[town].RegionId].Biome;
    }

    /// <summary>How a country closes over. The years are rounded from how fast such land grows, not from a source for each.</summary>
    private static ExportWildLand LandOf(Biome biome) => biome switch
    {
        Biome.TemperateForest => Land(WildGround.Wood, 8, 70, ("deer", 5), ("boar", 10), ("wolf", 25), ("bear", 60)),
        Biome.Taiga => Land(WildGround.Wood, 15, 110, ("elk", 8), ("wolf", 15), ("bear", 40)),
        Biome.TropicalForest => Land(WildGround.Wood, 3, 30, ("monkey", 3), ("wildPig", 5), ("bigCat", 25)),
        Biome.Grassland => Land(WildGround.Grass, 3, 15, ("hare", 2), ("deer", 6), ("wolf", 25)),
        Biome.Steppe => Land(WildGround.Grass, 4, 20, ("hare", 2), ("antelope", 8), ("wildHorse", 20), ("wolf", 25)),
        Biome.Savanna => Land(WildGround.Grass, 3, 15, ("antelope", 4), ("hyena", 6), ("bigCat", 20)),
        Biome.Desert => Land(WildGround.Dune, 3, 45, ("snake", 1), ("fox", 4), ("gazelle", 15)),
        Biome.Wetland => Land(WildGround.Marsh, 3, 20, ("heron", 2), ("otter", 8), ("boar", 10)),
        Biome.Tundra => Land(WildGround.Heath, 10, 60, ("fox", 4), ("reindeer", 12), ("wolf", 25)),
        Biome.Alpine => Land(WildGround.Heath, 10, 70, ("goat", 6), ("eagle", 10), ("wolf", 30)),
        _ => Land(WildGround.Ice, 2, 25, ("fox", 5)),
    } with { Biome = biome };

    private static ExportWildLand Land(WildGround becomes, int scrub, int grown, params (string Beast, int After)[] beasts) =>
        new(Biome.Ocean, becomes, scrub, grown, beasts.Select(one => new ExportReturn(one.Beast, one.After)).ToArray());
}
