using HistoryEngine.Core;
using HistoryEngine.Entities;

namespace HistoryEngine.World;

/// <summary>The beasts a town mostly keeps. Explicit values: part of the export format.</summary>
public enum Beast
{
    Cattle = 0,
    Sheep = 1,
    Goats = 2,
    Swine = 3,
    Horses = 4,
    Camels = 5,
    Reindeer = 6,
    Buffalo = 7,
}

/// <summary>What there is to keep on each kind of ground, and how much of a living it makes.</summary>
public static class Beasts
{
    /// <summary>The beasts that do best on this ground.</summary>
    /// <remarks>
    /// Broken or high country is for goats and sheep before its climate is asked anything, because that is
    /// what can walk it. The rest follows the cover: open dry grass for horses, wet lowland for buffalo, woods
    /// for swine.
    /// </remarks>
    public static Beast On(Region region)
    {
        if (region.Temperature < 3.0) return Beast.Reindeer;
        if (region.Ruggedness > 0.45 || region.MeanHeight > 1200.0)
        {
            return region.Temperature < 13.0 ? Beast.Sheep : Beast.Goats;
        }

        return region.Biome switch
        {
            Biome.Desert => region.Temperature > 18.0 ? Beast.Camels : Beast.Goats,
            Biome.Steppe => Beast.Horses,
            Biome.Grassland => region.Rainfall < 0.48 ? Beast.Sheep : Beast.Cattle,
            Biome.TemperateForest => Beast.Swine,
            Biome.TropicalForest or Biome.Wetland => Beast.Buffalo,
            _ => Beast.Cattle,
        };
    }

    /// <summary>The part of what the land gives that comes from the herd, for a town known for nothing else.</summary>
    public static double Share(Beast beast) => beast switch
    {
        Beast.Reindeer => 0.45,
        Beast.Camels => 0.40,
        Beast.Horses => 0.35,
        Beast.Sheep => 0.30,
        Beast.Goats => 0.30,
        Beast.Cattle => 0.22,
        Beast.Buffalo => 0.15,
        _ => 0.12,
    };

    /// <summary>Whether a sickness of one passes easily to the other.</summary>
    public static bool Kin(Beast a, Beast b) =>
        a == b
        || (a is Beast.Cattle or Beast.Buffalo && b is Beast.Cattle or Beast.Buffalo)
        || (a is Beast.Sheep or Beast.Goats && b is Beast.Sheep or Beast.Goats);

    /// <summary>Reads straight into "among the … of".</summary>
    public static string Label(Beast beast) => beast.ToString().ToLowerInvariant();
}

/// <summary>What one town keeps on its land and takes from its water.</summary>
public sealed class TownHerd
{
    public TownHerd(EntityId settlementId, Beast beast, int startYear, FishingGround? ground, double inheritedCatch)
    {
        SettlementId = settlementId;
        Beast = beast;
        StartYear = startYear;
        Ground = ground;
        InheritedCatch = inheritedCatch;
    }

    public EntityId SettlementId { get; }

    public Beast Beast { get; }

    public int StartYear { get; }

    /// <summary>The herd against what its pastures carry in an ordinary year, which is one.</summary>
    public double Level { get; set; } = 1.0;

    /// <summary>The level every tenth year since <see cref="StartYear"/>, in hundredths.</summary>
    public List<int> Levels { get; } = new();

    /// <summary>The water it fishes, shared with every other town on it. Null away from the sea and from lakes.</summary>
    public FishingGround? Ground { get; }

    /// <summary>The part of its living that came from the water before the record opened, if a census says so.</summary>
    public double InheritedCatch { get; }

    /// <summary>The last year a murrain reached it. Beasts that lived through one resist the next.</summary>
    public int? LastSick { get; set; }

    /// <summary>The part of what the land gives that comes from the herd.</summary>
    public double ShareFor(Settlement town) =>
        Beasts.Share(Beast) + (town.Specialization == SettlementSpecialization.Pastoral ? 0.25 : 0.0);

    /// <summary>What the land gives, against what it would with an ordinary herd and ordinary water.</summary>
    public double LandYield(Settlement town)
    {
        double beasts = 1.0 + (ShareFor(town) * (Math.Min(Level, 1.15) - 1.0));
        if (Ground is null) return beasts;

        // A town that is not known for fishing still eats fish, and its fields do not make up for all of it.
        double fish = town.Inherited is null ? 0.08 : 0.6 * InheritedCatch;
        return beasts * (1.0 - (fish * (1.0 - Ground.Yield)));
    }

    /// <summary>What a fishing town earns from its site and its trade, against ordinary water.</summary>
    public double CatchYield(Settlement town) =>
        Ground is null || town.Specialization != SettlementSpecialization.Fishing
            ? 1.0
            : DetMath.Lerp(0.35, 1.0, Ground.Yield);
}

/// <summary>A stretch of sea or a lake, and the fish left in it.</summary>
public sealed class FishingGround
{
    public FishingGround(int key, bool lake, double feeds, int startYear)
    {
        Key = key;
        IsLake = lake;
        Feeds = feeds;
        StartYear = startYear;
    }

    public int Key { get; }

    public bool IsLake { get; }

    /// <summary>People who can live from this water for good, all towns on it together.</summary>
    public double Feeds { get; }

    public int StartYear { get; }

    /// <summary>The fish left, against water nobody has touched.</summary>
    public double Stock { get; set; } = 1.0;

    /// <summary>The stock every tenth year since <see cref="StartYear"/>, in hundredths.</summary>
    public List<int> Stocks { get; } = new();

    /// <summary>The year the nets came up empty, while they still do.</summary>
    public int? FailedYear { get; set; }

    /// <summary>The town whose ruin was told, so that the same one is told of when the fish come back.</summary>
    public EntityId ToldOf { get; set; } = EntityId.None;

    /// <summary>What a day's fishing brings in, from nothing to one. Full nets as long as half the fish are there.</summary>
    public double Yield => DetMath.InverseLerp(0.05, 0.45, Stock);
}

/// <summary>A sickness of beasts, running or over.</summary>
public sealed class Murrain
{
    public Murrain(string name, Beast beast, EntityId originId, int startYear, double lethality, double virulence)
    {
        Name = name;
        Beast = beast;
        OriginId = originId;
        StartYear = startYear;
        Lethality = lethality;
        Virulence = virulence;
    }

    public string Name { get; }

    /// <summary>The beasts it began with. It takes their kin as easily and the others less.</summary>
    public Beast Beast { get; }

    public EntityId OriginId { get; }

    public int StartYear { get; }

    public int? EndYear { get; set; }

    /// <summary>The part of a herd it kills.</summary>
    public double Lethality { get; }

    /// <summary>How readily it goes from one herd to the next.</summary>
    public double Virulence { get; }

    /// <summary>Every town it reached, in the order it did.</summary>
    public List<MurrainVisit> Visits { get; } = new();

    public bool HasReached(EntityId settlementId) => Visits.Exists(visit => visit.SettlementId == settlementId);
}

/// <summary>A murrain in one town.</summary>
/// <param name="FromId">The town it came from, or none where it began.</param>
/// <param name="Lost">The part of the herd that died.</param>
public sealed record MurrainVisit(EntityId SettlementId, int Year, EntityId FromId, double Lost);

/// <summary>What <see cref="WorldFeatures.Herds"/> remembers.</summary>
public sealed class HerdState
{
    /// <summary>Years between two entries of the histories kept for the reader.</summary>
    public const int SampleYears = 10;

    public DetMap<EntityId, TownHerd> Towns { get; } = new();

    public DetMap<int, FishingGround> Grounds { get; } = new();

    public List<Murrain> Murrains { get; } = new();

    public TownHerd? Find(EntityId settlementId) =>
        Towns.TryGetValue(settlementId, out TownHerd? herd) ? herd : null;

    /// <summary>Whether a town's water has no fish worth going out for.</summary>
    public bool IsFishedOut(EntityId settlementId) => Find(settlementId)?.Ground?.FailedYear is not null;
}
