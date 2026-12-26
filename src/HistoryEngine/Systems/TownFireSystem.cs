using System.Globalization;
using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.World;

namespace HistoryEngine.Systems;

/// <summary>Towns burn, sicken from their water and build again. Runs only with <see cref="WorldFeatures.TownFires"/>.</summary>
/// <remarks>
/// <para><see cref="DisasterSystem"/> is the land turning on a town. This is the town turning on itself:
/// both dangers grow with the crowd, and neither touches a village. A place of wood under a dry sky burns, and
/// one that has been built again in stone does not burn the same way twice. Many people drinking from the
/// same few wells sicken, until somebody pays for clean water.</para>
///
/// <para>A fire kills few and ruins many: the homeless go to the nearest town of their realm, so most of
/// what a town loses another gains.</para>
/// </remarks>
public sealed class TownFireSystem : ISystem
{
    private const double TownFire = 0.0022;
    private const double CityFire = 0.0060;
    private const double TownSickness = 0.0012;
    private const double CitySickness = 0.0045;

    /// <summary>What a work or a library lost in one is said to have been lost to.</summary>
    internal const string GreatFire = "a great fire";

    /// <summary>Years after a great fire in which there is little left to burn.</summary>
    private const int Quiet = 25;

    /// <summary>Share of a town burnt below which the fire was put out and nobody wrote of it.</summary>
    private const double Remembered = 0.12;

    public string Name => "fires";

    public Cadence Cadence => Cadence.Annual;

    public void Tick(WorldState world, Stamp now)
    {
        int year = now.Year;
        TownFireState state = world.Features.TownFires ??= new TownFireState();
        Answer(world, state, year);

        IRng rng = world.Root.Fork(Name, year);
        foreach (Settlement town in world.Settlements)
        {
            if (!town.IsActive || town.Tier < SettlementTier.Town) continue;

            Region region = world.Regions[town.RegionId];
            if (!state.Towns.TryGetValue(town.Id, out TownFabric? fabric) || fabric is null)
            {
                fabric = new TownFabric { Stone = StoneAtFirst(region) };
                state.Towns[town.Id] = fabric;
            }

            IRng own = rng.Fork("town", town.Id.ToDiscriminator());
            if (own.Chance(FireRisk(world, town, region, fabric, year))) Burn(world, state, town, fabric, year, own);
            if (own.Chance(WaterRisk(town, region, fabric, year))) Sicken(world, state, town, region, fabric, year, own);
        }
    }

    /// <summary>What a town begins as: wood where there are woods, earth and stone where there are none.</summary>
    internal static double StoneAtFirst(Region region) => region.Biome switch
    {
        Biome.Desert => 0.70,
        Biome.Steppe or Biome.Savanna or Biome.Tundra or Biome.Alpine or Biome.Glacier => 0.45,
        Biome.Grassland => 0.25,
        _ => 0.08,
    };

    private static double FireRisk(WorldState world, Settlement town, Region region, TownFabric fabric, int year)
    {
        if (year - fabric.LastFire < Quiet) return 0.0;

        double risk = town.Tier == SettlementTier.City ? CityFire : TownFire;
        risk *= DetMath.Lerp(1.5, 0.6, region.Rainfall);
        risk *= DetMath.Lerp(1.4, 0.8, world.Harvest.QualityAt(region, year));
        if (town.Specialization is SettlementSpecialization.Crafts or SettlementSpecialization.Mining) risk *= 1.5;
        return risk * (1.0 - (0.8 * fabric.Stone));
    }

    private static double WaterRisk(Settlement town, Region region, TownFabric fabric, int year)
    {
        if (year - fabric.LastSickness < 15) return 0.0;

        double risk = town.Tier == SettlementTier.City ? CitySickness : TownSickness;
        risk *= DetMath.Lerp(0.6, 1.5, DetMath.InverseLerp(0.0, 25.0, region.Temperature));
        if (!region.HasRiver) risk *= 1.3;
        if (region.Biome == Biome.Wetland) risk *= 1.6;
        return fabric.CleanWaterSince is null ? risk : risk * 0.15;
    }

    private static void Burn(
        WorldState world, TownFireState state, Settlement town, TownFabric fabric, int year, IRng rng)
    {
        double wild = rng.NextDouble();
        double share = (0.06 + (0.64 * wild * wild)) * (1.0 - (0.6 * fabric.Stone));
        if (share < Remembered) return;

        fabric.LastFire = year;
        int lost = (int)(town.Population * share * rng.NextDouble(0.02, 0.07));
        int homeless = (int)(town.Population * share * rng.NextDouble(0.10, 0.25));
        EntityId refuge = Leave(world, town, homeless);
        Bury(world, town, lost);

        // Most of a library outlives a fire that did not reach it.
        if (share >= 0.3) Tomes.LoseCopies(world, town, year, GreatFire, LossFate.Destroyed, 0.7, rng);

        var calamity = new TownCalamity(town.Id, year, TownCalamityKind.Fire, share, lost);
        state.Calamities.Add(calamity);
        state.Pending.Add(new PendingAnswer(calamity, year + 2 + rng.NextInt(4 + (int)(share * 16.0))));

        var data = Chronicle.Data(("part", Part(share)));
        if (lost > 0) data["lost"] = lost.ToString(CultureInfo.InvariantCulture);
        world.Chronicle.Record(
            year,
            EventKind.TownBurned,
            town.Id,
            obj: refuge,
            location: town.CivilizationId,
            data: data);
    }

    private static void Sicken(
        WorldState world, TownFireState state, Settlement town, Region region, TownFabric fabric, int year, IRng rng)
    {
        double share = rng.NextDouble(0.02, 0.09);
        int lost = (int)(town.Population * share);
        if (lost == 0) return;

        fabric.LastSickness = year;
        fabric.Sicknesses++;
        Bury(world, town, lost);

        var calamity = new TownCalamity(town.Id, year, TownCalamityKind.FoulWater, share, lost);
        state.Calamities.Add(calamity);

        // The first time it is bad luck. After that somebody asks where the water comes from.
        if (fabric.CleanWaterSince is null && fabric.Sicknesses > 1 && rng.Chance(0.6))
        {
            state.Pending.Add(new PendingAnswer(calamity, year + rng.NextInt(4, 18)));
        }

        world.Chronicle.Record(
            year,
            EventKind.WaterSickened,
            town.Id,
            location: town.CivilizationId,
            data: Chronicle.Data(
                ("water", region.HasRiver ? "the river water" : "the water of its wells"),
                ("lost", lost.ToString(CultureInfo.InvariantCulture))));
    }

    /// <summary>Finishes what was being built, in the towns that are still there.</summary>
    private static void Answer(WorldState world, TownFireState state, int year)
    {
        for (int i = 0; i < state.Pending.Count; i++)
        {
            PendingAnswer work = state.Pending[i];
            if (work.Due > year) continue;

            state.Pending.RemoveAt(i--);
            TownCalamity calamity = work.Calamity;
            Settlement town = world.Settlements[calamity.SettlementId];
            if (!town.IsActive) continue;

            TownFabric fabric = state.Towns[town.Id];
            if (calamity.Kind == TownCalamityKind.FoulWater)
            {
                if (fabric.CleanWaterSince is not null) continue;
                calamity.AnsweredYear = year;
                fabric.CleanWaterSince = year;
                world.Chronicle.Record(
                    year,
                    EventKind.WaterBrought,
                    town.Id,
                    location: town.CivilizationId,
                    data: Chronicle.Data(("work", WaterWork(world.Regions[town.RegionId]))));
                continue;
            }

            Region region = world.Regions[town.RegionId];
            IRng rng = world.Root.Fork("fires.rebuild", town.Id.ToDiscriminator()).Fork("year", calamity.Year);
            double means = 0.15 + (region.Ruggedness * 0.3) + (town.Tier == SettlementTier.City ? 0.3 : 0.0)
                + (town.IsCapital ? 0.15 : 0.0) + (calamity.Share * 0.3);
            calamity.AnsweredYear = year;
            calamity.InStone = rng.Chance(means);
            fabric.Stone = Math.Min(0.92, fabric.Stone + (calamity.Share * (calamity.InStone ? 0.9 : 0.1)));

            // Houses going up again is what everybody expects. A town changing its face is worth a line.
            world.Chronicle.Record(
                year,
                EventKind.TownRebuilt,
                town.Id,
                location: town.CivilizationId,
                data: Chronicle.Data(
                    ("how", calamity.InStone ? "in stone" : "in wood, as before"),
                    ("since", Chronicle.Years(year - calamity.Year))),
                significance: calamity.InStone ? Significance.Notable : Significance.Routine);
        }
    }

    /// <summary>Sends people to the nearest other town of the realm, and says which. None when there is none.</summary>
    private static EntityId Leave(WorldState world, Settlement town, int people)
    {
        if (people <= 0) return EntityId.None;

        Settlement? nearest = null;
        double best = double.MaxValue;
        foreach (Settlement other in world.ActiveSettlementsOf(world.Civilizations[town.CivilizationId]))
        {
            if (other.Id == town.Id) continue;
            double distance = world.DistanceSquared(town.X, town.Z, other.X, other.Z);
            if (distance >= best) continue;
            best = distance;
            nearest = other;
        }

        if (nearest is null) return EntityId.None;
        town.Population -= people;
        nearest.Population += people;
        return nearest.Id;
    }

    private static void Bury(WorldState world, Settlement town, int lost)
    {
        if (lost <= 0) return;

        town.Population = Math.Max(0, town.Population - lost);
        Civilization realm = world.Civilizations[town.CivilizationId];
        realm.Population = Math.Max(0, realm.Population - lost);
        Realms.Suffered(world, town, lost);
    }

    private static string Part(double share) => share switch
    {
        < 0.22 => "a whole quarter",
        < 0.40 => "a third of its houses",
        < 0.55 => "half of its houses",
        _ => "most of its houses",
    };

    private static string WaterWork(Region region) =>
        region.Ruggedness >= 0.35 ? "a covered conduit from the hills"
        : region.Rainfall < 0.3 ? "great cisterns for the rain"
        : "deep wells lined with stone";
}
