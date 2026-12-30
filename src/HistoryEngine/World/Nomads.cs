using HistoryEngine.Core;
using HistoryEngine.Entities;

namespace HistoryEngine.World;

/// <summary>How a people lives. Explicit values: a pack may name one.</summary>
public enum PeopleWay
{
    Settled = 0,

    /// <summary>With the herds, from winter ground to summer pasture and back (#428).</summary>
    Herding = 1,

    /// <summary>In the desert: with the herds from well to well, and with goods between far towns.</summary>
    Caravans = 2,

    /// <summary>In the cold: in small groups, after the reindeer inland and the beasts of the sea on the coast.</summary>
    Ice = 3,
}

/// <summary>What a community that moves lives from. Explicit values: part of the export format.</summary>
public enum CampKind
{
    Steppe = 0,
    Desert = 1,
    Reindeer = 2,

    /// <summary>Hunting and fishing on a cold shore. It keeps no herd: <see cref="HerdingCamp.Herd"/> is the game and the fish.</summary>
    Coast = 3,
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

    /// <summary>With <see cref="WorldFeatures.Climate"/>: the country had turned mild or wet enough to plough.</summary>
    Climate = 4,
}

/// <summary>Goods that desert herders carry between two towns every year.</summary>
public sealed record Caravan(EntityId FromId, EntityId ToId, int FromYear)
{
    public int? ToYear { get; internal set; }

    /// <summary>The year a war closed the way, while it is closed.</summary>
    internal int? ShutIn { get; set; }
}

/// <summary>Where a community was in each quarter of the year, from this year on.</summary>
public sealed record HerdingYear(int FromYear, IReadOnlyList<EntityId> Quarters);

/// <summary>
/// One herding community. Its settlement is the place where it spends the winter.
/// </summary>
public sealed class HerdingCamp
{
    public HerdingCamp(EntityId townId, EntityId winterId, CampKind kind, Beast beast, int startYear)
    {
        Kind = kind;
        TownId = townId;
        WinterId = winterId;
        Beast = beast;
        StartYear = startYear;
        At = winterId;
    }

    public EntityId TownId { get; }

    public EntityId WinterId { get; }

    public CampKind Kind { get; }

    /// <summary>What it herds. Says nothing on the coast.</summary>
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

    /// <summary>The roads they have carried goods on, the last one open or not.</summary>
    public List<Caravan> Caravans { get; } = new();

    public Caravan? Road => Caravans.Count > 0 && Caravans[^1].ToYear is null ? Caravans[^1] : null;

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

    /// <summary>People that one good region feeds, by <see cref="CampKind"/>.</summary>
    private static readonly double[] FedByRegion = { 520.0, 270.0, 90.0, 115.0 };

    /// <summary>What a caravan over 2,000 units is worth to those who lead it, and at most to the town at each end.</summary>
    private const double CaravanFeeds = 220.0, CaravanBrings = 220.0;

    /// <summary>What a hard winter does to people who have always lived in one.</summary>
    private const double UsedToCold = 0.4;

    /// <summary>What a yearly market is worth to the herders, in people fed.</summary>
    private const double MarketFeeds = 160.0;

    public DetMap<EntityId, HerdingCamp> Camps { get; } = new();

    /// <summary>The cultures that live on the move, and how.</summary>
    public DetMap<EntityId, PeopleWay> Cultures { get; } = new();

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
        double grass = Worth(camp.Kind, world.Regions[camp.WinterId]) * 0.8;
        if (!camp.Near.IsNone) grass += Worth(camp.Kind, world.Regions[camp.Near]) * 0.9 / Grazing(camp.Near);
        if (!camp.Far.IsNone) grass += Worth(camp.Kind, world.Regions[camp.Far]) / Grazing(camp.Far);

        // Half a herd is hunger, not the end of half the people: they slaughter, borrow and hunt.
        return FedByRegion[(int)camp.Kind] * grass * DetMath.Lerp(0.45, 1.0, Math.Min(camp.Herd, 1.1));
    }

    /// <summary>What the yearly market brings, to the herders or to the town they come to.</summary>
    internal double FromMarket(WorldState world, Settlement town)
    {
        if (Moving(town.Id) is { } own)
        {
            // Furs and ivory are worth little less than horses, and there are far fewer mouths to share them.
            double market = own.MarketId.IsNone ? 0.0 : own.Kind is CampKind.Reindeer or CampKind.Coast ? MarketFeeds * 0.4 : MarketFeeds;
            return own.Road is { ShutIn: null } road ? market + (CaravanFeeds * Length(world, road)) : market;
        }

        double brought = 0.0;
        for (int i = 0; i < Camps.Count; i++)
        {
            HerdingCamp camp = Camps.Values[i];
            if (camp.IsMoving && camp.MarketId == town.Id) brought += Math.Min(120.0, world.Settlements[camp.TownId].Population * 0.1);
            if (camp.IsMoving && camp.Road is { ShutIn: null } road && (road.FromId == town.Id || road.ToId == town.Id))
            {
                brought += Math.Min(CaravanBrings, town.Population * 0.08) * Length(world, road);
            }
        }

        return brought;
    }

    /// <summary>What a road is worth for its length: what comes from far away is dear.</summary>
    private static double Length(WorldState world, Caravan road)
    {
        Settlement from = world.Settlements[road.FromId], to = world.Settlements[road.ToId];
        return DetMath.Clamp(world.Distance(from.X, from.Z, to.X, to.Z) / 2000.0, 0.5, 1.5);
    }

    /// <summary>What a region gives to those who live this way, from nothing to one.</summary>
    public static double Worth(CampKind kind, Region region)
    {
        if (!region.IsLand) return 0.0;
        switch (kind)
        {
            case CampKind.Steppe: return Grass(region);

            // Camels and goats need wells more than grass, and a river is the best of wells.
            case CampKind.Desert:
                double cover = region.Biome switch
                {
                    Biome.Desert => 0.6, Biome.Steppe => 0.9, Biome.Savanna or Biome.Grassland => 0.8, _ => 0.0,
                };
                return cover == 0.0 ? 0.0 : Math.Min(1.0, cover + (0.3 * region.RiverAccess)) * DetMath.Lerp(1.0, 0.8, region.Ruggedness);

            case CampKind.Reindeer:
                return region.Biome switch
                {
                    Biome.Tundra => 1.0, Biome.Taiga => 0.6, Biome.Alpine => 0.4, Biome.Steppe or Biome.Grassland or Biome.TemperateForest => 0.3, _ => 0.0,
                };

            default:
                return region.IsCoastal ? 1.0 : region.Biome is Biome.Tundra or Biome.Taiga ? 0.35 : 0.0;
        }
    }

    /// <summary>What is left of a hard winter for this town, in a world where some peoples live in the cold.</summary>
    internal static double WinterToll(WorldState world, Settlement town) =>
        world.Features.Nomads?.Moving(town.Id) is { Kind: CampKind.Reindeer or CampKind.Coast } ? UsedToCold : 1.0;

    // ---- The desert and its rivers ----

    /// <summary>People that the fields by a desert river feed, beyond what the dry land around would.</summary>
    private const double RiverFields = 2000.0;

    /// <summary>A place where a river runs past the houses.</summary>
    internal static bool ByRiver(Settlement town) => town.Site is SiteCharacter.Riverside or SiteCharacter.Confluence or SiteCharacter.Estuary;

    /// <summary>What a town by a desert river reaps from the ground that the water covers.</summary>
    /// <remarks>
    /// Not in proportion to its part of the region: the good ground is a strip along the water, and those who build there have it to themselves.
    /// </remarks>
    internal static double FromRiver(WorldState world, Settlement town, Region region, double landShare) =>
        world.Config.Features.HasFlag(WorldFeatures.Nomads) && region.Biome == Biome.Desert && ByRiver(town)
            ? RiverFields * DetMath.Lerp(0.5, 1.0, region.RiverAccess) * DetMath.Sqrt(landShare) : 0.0;

    /// <summary>How much more a people wants a region for the way it lives. Nothing for those who live in towns.</summary>
    internal static double Draw(WorldState world, Civilization realm, Region region) =>
        world.Features.Nomads?.Cultures.TryGetValue(realm.CultureId, out PeopleWay way) == true
            ? way switch
            {
                PeopleWay.Caravans when region.Biome == Biome.Desert => 0.15 + (0.8 * region.RiverAccess),
                PeopleWay.Ice when region.Biome == Biome.Tundra => 0.3,
                PeopleWay.Herding when region.Biome == Biome.Steppe => 0.15,
                _ => 0.0,
            }
            : 0.0;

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
