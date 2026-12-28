using HistoryEngine.Core;
using HistoryEngine.Entities;

namespace HistoryEngine.World;

/// <summary>How a people lives. Explicit values: a pack may name one.</summary>
public enum PeopleWay
{
    Settled = 0,

    /// <summary>With the herds, from winter ground to summer pasture and back (#428).</summary>
    Herding = 1,
}

/// <summary>Why herders stopped moving. Explicit values: part of the export format.</summary>
public enum SettledFor
{
    /// <summary>They had lived for long under a realm of towns and fields.</summary>
    Conquest = 0,

    /// <summary>Their winter ground was good enough to plough.</summary>
    GoodLand = 1,

    /// <summary>There was nowhere left to drive the herds.</summary>
    NoPasture = 2,

    /// <summary>Too few beasts were left to live from.</summary>
    LostHerds = 3,
}

/// <summary>Where a community was in each quarter of the year, from this year on.</summary>
public sealed record HerdingYear(int FromYear, IReadOnlyList<EntityId> Quarters);

/// <summary>
/// One herding community. Its settlement is the place where it spends the winter.
/// </summary>
public sealed class HerdingCamp
{
    public HerdingCamp(EntityId townId, EntityId winterId, Beast beast, int startYear)
    {
        TownId = townId;
        WinterId = winterId;
        Beast = beast;
        StartYear = startYear;
        At = winterId;
    }

    public EntityId TownId { get; }

    public EntityId WinterId { get; }

    public Beast Beast { get; }

    public int StartYear { get; }

    /// <summary>The ground they graze in the mild parts of the year, or none.</summary>
    public EntityId Near { get; set; } = EntityId.None;

    /// <summary>The ground they graze in summer, or none when all pastures are closed to them.</summary>
    public EntityId Far { get; set; } = EntityId.None;

    /// <summary>The region where the herds and most of the people are now.</summary>
    public EntityId At { get; set; }

    /// <summary>The herd against what its pastures carry in an ordinary year, which is one.</summary>
    public double Herd { get; set; } = 1.0;

    /// <summary>The town they come to trade at every year, or none.</summary>
    public EntityId MarketId { get; set; } = EntityId.None;

    public int? MarketSince { get; set; }

    /// <summary>The year they came under a realm that does not live with the herds, while they still are.</summary>
    public int? RuledSince { get; set; }

    /// <summary>The year they were left without a summer pasture, while they still are.</summary>
    public int? ShutOutSince { get; set; }

    public int? SettledYear { get; set; }

    public SettledFor? Reason { get; set; }

    /// <summary>The last war in which an army came and found nobody.</summary>
    public EntityId MissedBy { get; set; } = EntityId.None;

    /// <summary>One entry each time the year they live changes.</summary>
    public List<HerdingYear> Years { get; } = new();

    internal List<EntityId> ThisYear { get; } = new();

    public bool IsMoving => SettledYear is null;

    public bool IsAway => IsMoving && At != WinterId;
}

/// <summary>What <see cref="WorldFeatures.Nomads"/> remembers.</summary>
/// <remarks>
/// <para><b>The people really go.</b> While a camp is away, most of its people are in another region:
/// <see cref="Present"/> is what is left in the winter place, and an army, a plague or a flood that comes there finds only
/// those. <see cref="Settlement.Population"/> stays the whole community, so that nobody is counted twice or lost on
/// the way.</para>
/// </remarks>
public sealed class NomadState
{
    /// <summary>The part of the people that goes with the herds. The rest keep the winter place.</summary>
    public const double Leaving = 0.85;

    /// <summary>People that good open grass feeds through their herds, over one region.</summary>
    private const double FedByRegion = 520.0;

    /// <summary>What a yearly market is worth to the herders, in people fed.</summary>
    private const double MarketFeeds = 160.0;

    public DetMap<EntityId, HerdingCamp> Camps { get; } = new();

    /// <summary>The cultures that live with the herds.</summary>
    public DetMap<EntityId, int> Cultures { get; } = new();

    /// <summary>How many settlements have been asked whether they are a camp.</summary>
    internal int Asked { get; set; }

    /// <summary>The camp of a settlement, while its people still move.</summary>
    public HerdingCamp? Moving(EntityId townId) =>
        Camps.TryGetValue(townId, out HerdingCamp? camp) && camp!.IsMoving ? camp : null;

    /// <summary>How many people are in the settlement now.</summary>
    public static int Present(WorldState world, Settlement town) =>
        world.Features.Nomads?.Moving(town.Id) is { IsAway: true }
            ? town.Population - (int)(town.Population * Leaving)
            : town.Population;

    /// <summary>What the grass of a region is worth to a herd, from nothing to one.</summary>
    public static double Grass(Region region)
    {
        if (!region.IsLand) return 0.0;
        double cover = region.Biome switch
        {
            Biome.Steppe => 1.0,
            Biome.Grassland => 0.95,
            Biome.Savanna => 0.8,
            Biome.Alpine => 0.45,
            Biome.Tundra or Biome.Taiga or Biome.TemperateForest or Biome.Wetland => 0.3,
            Biome.Desert => 0.15,
            _ => 0.0,
        };
        return cover * DetMath.Lerp(1.0, 0.7, region.Ruggedness);
    }

    /// <summary>The people a camp can feed from its pastures, which it shares with the others that graze there.</summary>
    internal double FromHerds(WorldState world, HerdingCamp camp)
    {
        double grass = Grass(world.Regions[camp.WinterId]) * 0.8;
        if (!camp.Near.IsNone) grass += Grass(world.Regions[camp.Near]) * 0.9 / Grazing(camp.Near);
        if (!camp.Far.IsNone) grass += Grass(world.Regions[camp.Far]) / Grazing(camp.Far);

        // Half a herd is hunger, not the end of half the people: they slaughter, borrow and hunt.
        return FedByRegion * grass * DetMath.Lerp(0.45, 1.0, Math.Min(camp.Herd, 1.1));
    }

    /// <summary>What the yearly market brings, to the herders or to the town they come to.</summary>
    internal double FromMarket(WorldState world, Settlement town)
    {
        if (Moving(town.Id) is { } own) return own.MarketId.IsNone ? 0.0 : MarketFeeds;

        double brought = 0.0;
        for (int i = 0; i < Camps.Count; i++)
        {
            HerdingCamp camp = Camps.Values[i];
            if (camp.IsMoving && camp.MarketId == town.Id) brought += Math.Min(120.0, world.Settlements[camp.TownId].Population * 0.1);
        }

        return brought;
    }

    /// <summary>How many camps graze a region.</summary>
    internal int Grazing(EntityId region)
    {
        int count = 0;
        for (int i = 0; i < Camps.Count; i++)
        {
            HerdingCamp camp = Camps.Values[i];
            if (camp.IsMoving && (camp.Near == region || camp.Far == region)) count++;
        }

        return Math.Max(1, count);
    }
}
