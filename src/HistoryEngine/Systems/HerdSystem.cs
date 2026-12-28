using System.Globalization;
using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Terrain;
using HistoryEngine.World;

namespace HistoryEngine.Systems;

/// <summary>Herds, fisheries and the sickness of beasts. Runs only with <see cref="WorldFeatures.Herds"/>.</summary>
/// <remarks>
/// <para>Two stocks that people live from and can lose. A herd grows back to what its pastures carry, follows
/// the harvest a year or two behind, and can be cut down by a murrain. A fishing ground is shared by every
/// town on it, so one that takes too much ruins it for the others too.</para>
/// <para>What either is worth to a town goes through one place, <see cref="TownHerd.LandYield"/> and
/// <see cref="TownHerd.CatchYield"/>, which <see cref="PopulationSystem"/> multiplies its capacity by. Hunger,
/// flight and empty villages then come from the systems that already make them.</para>
/// </remarks>
public sealed class HerdSystem : ISystem
{
    /// <summary>How fast a herd grows back, a year, while there is grass to spare.</summary>
    private const double HerdGrowth = 0.14;

    /// <summary>Side of one fishing ground, in world units.</summary>
    private const int GroundSize = 768;

    /// <summary>How fast fish breed, a year, while there are few of them.</summary>
    private const double FishGrowth = 0.18;

    /// <summary>People an ordinary ground feeds for good.</summary>
    private const double SeaFeeds = 2600.0;
    private const double LakeFeeds = 1300.0;

    /// <summary>How much of its living a town on the water takes from it when it is known for something else.</summary>
    private const double IdleBoats = 0.18;

    /// <summary>Stock at which the nets come up empty, and at which the boats go out again.</summary>
    private const double FailedStock = 0.12;
    private const double ReturnedStock = 0.50;

    /// <summary>Years a fishing town waits for the fish before it turns to other work.</summary>
    private const int YearsToTurn = 15;

    private const double MurrainPerHerd = 0.00012;
    private const double MurrainCeiling = 0.010;

    /// <summary>How far beasts are driven to a neighbour's market, in world units.</summary>
    private const double DrivingRange = 800.0;

    /// <summary>How far an army drives the beasts it took.</summary>
    private const double MarchingRange = 1400.0;

    /// <summary>Years the survivors of a murrain keep some protection from the next.</summary>
    private const int YearsOfResistance = 20;

    public string Name => "herds";

    public Cadence Cadence => Cadence.Annual;

    public void Tick(WorldState world, Stamp now)
    {
        HerdState herds = world.Features.Herds ??= new HerdState();
        int year = now.Year;

        // How many people live from each ground this year, and the largest town among them.
        var hungry = new DetMap<int, double>();
        var chief = new DetMap<int, Settlement>();

        foreach (Settlement town in world.Settlements)
        {
            if (!town.IsActive || town.CivilizationId.IsNone) continue;
            TownHerd herd = herds.Find(town.Id) ?? Settle(world, herds, town, year);
            Graze(world, town, herd, year);

            if (herd.Ground is not { } ground) continue;
            bool fishing = town.Specialization == SettlementSpecialization.Fishing;
            double mouths = town.Population * (fishing ? 1.0 : Math.Max(IdleBoats, herd.InheritedCatch));
            hungry[ground.Key] = hungry.GetOrDefault(ground.Key, 0.0) + mouths;
            if (!chief.TryGetValue(ground.Key, out Settlement? first) || IsChief(town, first!)) chief[ground.Key] = town;
            if (fishing && ground.FailedYear is { } failed && year - failed >= YearsToTurn
                && world.Peoples?.KnownFor(town) is null)
            {
                // SpecializationSystem finds it something else, this year.
                town.Specialization = SettlementSpecialization.None;
            }
        }

        for (int i = 0; i < herds.Grounds.Count; i++)
        {
            FishingGround ground = herds.Grounds.Values[i];
            chief.TryGetValue(ground.Key, out Settlement? largest);
            Fish(world, ground, hungry.GetOrDefault(ground.Key, 0.0), largest, year);
        }

        Sicken(world, herds, year);
    }

    /// <summary>A fishing town before any other, and a larger one before a smaller.</summary>
    private static bool IsChief(Settlement town, Settlement than)
    {
        bool fishing = town.Specialization == SettlementSpecialization.Fishing;
        bool thanFishing = than.Specialization == SettlementSpecialization.Fishing;
        return fishing == thanFishing ? town.Population > than.Population : fishing;
    }

    private static TownHerd Settle(WorldState world, HerdState herds, Settlement town, int year)
    {
        double land = town.Inherited is { } source ? source.Land + source.Water + source.Crops : 0.0;
        var herd = new TownHerd(
            town.Id,
            Beasts.On(world.Regions[town.RegionId]),
            year,
            GroundOf(world, herds, town, year),
            land > 0.0 ? town.Inherited!.Water / land : 0.0);
        herds.Towns[town.Id] = herd;
        return herd;
    }

    // ---- Fisheries ----

    /// <summary>The water a town fishes: the sea where its country touches it, or else a lake in sight.</summary>
    private static FishingGround? GroundOf(WorldState world, HerdState herds, Settlement town, int year)
    {
        Hydrology water = world.Terrain.Hydrology;
        bool sea = world.Regions[town.RegionId].IsCoastal || water.IsCoast(town.X, town.Z);
        if (!sea && !IsOnLake(world, town)) return null;

        // Sea and lake grounds of one square are two stocks.
        int key = (((town.Z / GroundSize) * 4096) + (town.X / GroundSize)) * 2 + (sea ? 0 : 1);
        if (herds.Grounds.TryGetValue(key, out FishingGround? known)) return known;

        // Some water is richer than other, and it is the water that is, not the town that found it.
        double rich = world.Root.Fork("fishing-ground", key).NextDouble(0.6, 1.5);
        var ground = new FishingGround(key, !sea, (sea ? SeaFeeds : LakeFeeds) * rich, year);
        herds.Grounds[key] = ground;
        return ground;
    }

    /// <summary>Read from the terrain already sampled, so it costs none.</summary>
    private static bool IsOnLake(WorldState world, Settlement town)
    {
        int step = world.Config.RegionSize;
        for (int dz = -1; dz <= 1; dz++)
        {
            for (int dx = -1; dx <= 1; dx++)
            {
                int x = Math.Clamp(town.X + (dx * step), 0, world.Config.WorldSize - 1);
                int z = Math.Clamp(town.Z + (dz * step), 0, world.Config.WorldSize - 1);
                if (world.Terrain.SampleCoarse(x, z).Water == WaterKind.Lake) return true;
            }
        }

        return false;
    }

    private static void Fish(WorldState world, FishingGround ground, double mouths, Settlement? largest, int year)
    {
        double stock = ground.Stock;

        // Boats that find little stay out less, and once the water is empty most of them are laid up.
        double effort = mouths / ground.Feeds * DetMath.Clamp01(stock / 0.40);
        if (ground.FailedYear is not null) effort *= 0.15;

        double season = world.Root.Fork("fishing-year", ground.Key).Fork("on", year).NextDouble(0.7, 1.3);
        double bred = FishGrowth * season * stock * (1.0 - stock);
        double caught = Math.Min(effort * FishGrowth * 0.25, stock * 0.5);
        ground.Stock = DetMath.Clamp(stock + bred - caught, 0.02, 1.0);

        if ((year - ground.StartYear) % HerdState.SampleYears == 0) ground.Stocks.Add(Hundredths(ground.Stock));

        if (ground.FailedYear is null && ground.Stock < FailedStock)
        {
            ground.FailedYear = year;
            ground.ToldOf = EntityId.None;

            // A few boats of a farming town coming home empty is not history.
            if (largest?.Specialization != SettlementSpecialization.Fishing || largest.Tier < SettlementTier.Village) return;
            ground.ToldOf = largest.Id;
            world.Chronicle.Record(
                year, EventKind.FisheryFailed, largest.Id, obj: largest.CivilizationId, location: largest.RegionId);
        }
        else if (ground.FailedYear is { } failed && ground.Stock > ReturnedStock)
        {
            ground.FailedYear = null;
            if (ground.ToldOf.IsNone) return;
            Settlement told = world.Settlements[ground.ToldOf];
            if (!told.IsActive) return;
            world.Chronicle.Record(
                year, EventKind.FisheryReturned, told.Id, obj: told.CivilizationId, location: told.RegionId,
                extra: WorkingLives.Lead(world, EventKind.FisheryReturned, told, null, year, WorkingLives.Fishing),
                data: Chronicle.Data(("years", Chronicle.Years(year - failed))));
        }
    }

    // ---- Herds ----

    private static void Graze(WorldState world, Settlement town, TownHerd herd, int year)
    {
        double grass = DetMath.Lerp(0.72, 1.28, world.HarvestIn(world.Regions[town.RegionId], year));
        double room = 1.0 - (herd.Level / grass);

        // Beasts that outnumber the grass are slaughtered or starve faster than calves replace them.
        herd.Level = DetMath.Clamp(herd.Level * (1.0 + (HerdGrowth * room * (room < 0.0 ? 2.0 : 1.0))), 0.05, 1.3);
        if ((year - herd.StartYear) % HerdState.SampleYears == 0) herd.Levels.Add(Hundredths(herd.Level));
    }

    private static int Hundredths(double value) => (int)Math.Round(value * 100.0, MidpointRounding.AwayFromZero);

    // ---- The sickness of beasts ----

    private void Sicken(WorldState world, HerdState herds, int year)
    {
        Murrain? running = herds.Murrains.Count > 0 && herds.Murrains[^1].EndYear is null ? herds.Murrains[^1] : null;
        if (running is not null)
        {
            Spread(world, herds, running, year);
            return;
        }

        IRng rng = world.Root.Fork("murrain", year);
        var seats = new List<Settlement>();
        double exposure = 0.0;
        foreach (Settlement town in world.Settlements)
        {
            if (!town.IsActive || town.Tier < SettlementTier.Village || herds.Find(town.Id) is null) continue;
            seats.Add(town);
            exposure += Exposure(herds, town);
        }

        if (!rng.Chance(PlagueSystem.SoftCap(MurrainPerHerd * exposure, MurrainCeiling))) return;

        Settlement origin = rng.PickWeighted(seats, town => Exposure(herds, town));
        Beast beast = herds.Find(origin.Id)!.Beast;
        var murrain = new Murrain(
            Christen(herds, rng), beast, origin.Id, year,
            lethality: rng.NextDouble(0.30, 0.70),
            virulence: rng.NextDouble(0.45, 0.95));
        herds.Murrains.Add(murrain);
        Reach(herds, murrain, origin, EntityId.None, year, rng);

        world.Chronicle.Record(
            year, EventKind.MurrainBegan, origin.Id, obj: origin.CivilizationId, location: origin.RegionId,
            data: Chronicle.Data(("name", murrain.Name), ("beasts", Beasts.Label(beast))));
    }

    /// <summary>Herders and drovers bring it about: large towns where beasts are much of the living.</summary>
    private static double Exposure(HerdState herds, Settlement town) =>
        herds.Find(town.Id)!.ShareFor(town) * 10.0 * PlagueSystem.PopulationTraffic(town.Population);

    /// <summary>
    /// A year of it: from every town it reached last year to those they trade with, drive beasts to, or are at
    /// war with.
    /// </summary>
    /// <remarks>
    /// By the year and not on the docket as a plague is, because nobody dates the death of a cow. As with a
    /// plague, every town it reaches makes the others warier.
    /// </remarks>
    private static void Spread(WorldState world, HerdState herds, Murrain murrain, int year)
    {
        IRng rng = world.Root.Fork("murrain-spread", year);
        int known = murrain.Visits.Count;
        for (int i = 0; i < known; i++)
        {
            MurrainVisit visit = murrain.Visits[i];
            if (visit.Year != year - 1) continue;
            Settlement source = world.Settlements[visit.SettlementId];
            if (!source.IsActive) continue;

            var routes = new DetMap<EntityId, double>();
            foreach (TradeRoute route in TradeRoutes.From(world, source.Id))
            {
                routes[route.SettlementAId == source.Id ? route.SettlementBId : route.SettlementAId] = route.Traffic;
            }

            IReadOnlyList<EntityId> enemies = EnemiesOf(world, source.CivilizationId);
            foreach (Settlement town in world.Settlements)
            {
                if (!town.IsActive || town.Id == source.Id || herds.Find(town.Id) is not { } herd) continue;

                double distance = world.Distance(source.X, source.Z, town.X, town.Z);
                double near = 1.0 - DetMath.InverseLerp(0.0, DrivingRange, distance);
                double way = near * near;
                if (routes.TryGetValue(town.Id, out double traffic)) way = Math.Max(way, 0.20 + (traffic * 0.5));
                if (distance < MarchingRange && enemies.Contains(town.CivilizationId)) way = Math.Max(way, 0.30);
                if (way <= 0.0 || murrain.HasReached(town.Id)) continue;

                double chance = murrain.Virulence * way / (1.0 + (0.12 * murrain.Visits.Count));
                if (!Beasts.Kin(murrain.Beast, herd.Beast)) chance *= 0.4;
                if (herd.LastSick is { } last && year - last < YearsOfResistance) chance *= 0.25;
                if (rng.Chance(DetMath.Clamp01(chance))) Reach(herds, murrain, town, source.Id, year, rng);
            }
        }

        if (murrain.Visits.Count > known) return;
        murrain.EndYear = year;
        var data = Chronicle.Data(("name", murrain.Name), ("years", Chronicle.Years(year - murrain.StartYear)));
        if (known > 1) data["reached"] = known.ToString(CultureInfo.InvariantCulture);
        world.Chronicle.Record(year, EventKind.MurrainEnded, murrain.OriginId, data: data);
    }

    private static IReadOnlyList<EntityId> EnemiesOf(WorldState world, EntityId realm)
    {
        var enemies = new List<EntityId>();
        foreach (War war in world.ActiveWars())
        {
            if (war.EnemiesOf(realm) is { } side) enemies.AddRange(side);
        }

        return enemies;
    }

    private static void Reach(HerdState herds, Murrain murrain, Settlement town, EntityId from, int year, IRng rng)
    {
        TownHerd herd = herds.Find(town.Id)!;
        double lost = murrain.Lethality * rng.NextDouble(0.7, 1.25);
        if (!Beasts.Kin(murrain.Beast, herd.Beast)) lost *= 0.5;
        herd.Level *= 1.0 - lost;
        herd.LastSick = year;
        murrain.Visits.Add(new MurrainVisit(town.Id, year, from, lost));
    }

    private static string Christen(HerdState herds, IRng rng)
    {
        string name = "";
        for (int attempt = 0; attempt < 12; attempt++)
        {
            name = rng.Pick(Adjectives) + " " + rng.Pick(Nouns);
            if (!herds.Murrains.Exists(murrain => murrain.Name == name)) break;
        }

        return name;
    }

    // Every word has French in the viewer's fr.json, under `names`.
    private static readonly string[] Adjectives =
    {
        "Black", "Foaming", "Lame", "Hollow", "Staggering", "Grey", "Silent", "Blistered", "Lean",
    };

    private static readonly string[] Nouns = { "Murrain", "Rot", "Languor" };
}
