using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.World;

namespace HistoryEngine.Systems;

/// <summary>Fields tire and rest, woods are cut and grow back. Runs only with <see cref="WorldFeatures.Land"/>.</summary>
/// <remarks>
/// <para>Both stocks grow back from what is left, as the wild food of the Stone Age model does: quickly
/// from half, and hardly at all from nothing. What takes from them is people, so land that is left alone
/// recovers and land that stays crowded does not.</para>
///
/// <para>It decides nothing about a town. <see cref="PopulationSystem"/> reads what the soil still yields,
/// <see cref="Crafts"/> asks whether any wood still stands, and decline, hunger, closed workshops and
/// abandonment follow from the rules they already had.</para>
///
/// <para>Draws no numbers.</para>
/// </remarks>
public sealed class LandSystem : ISystem
{
    /// <summary>Below this share a town's fields are worn out, and above <see cref="Rested"/> they are not any more.</summary>
    private const double WornOut = 0.45;
    private const double Rested = 0.70;

    /// <summary>Share of its fertility that fully used soil loses in a year, before it rests.</summary>
    private const double Wear = 0.0095;

    /// <summary>What a region feeds without anybody ploughing: gardens, herds and the wild.</summary>
    private const double Gardens = 350.0;

    /// <summary>However hungry a town is, its fields can only be ploughed so often.</summary>
    private const double MostPressure = 2.5;

    /// <summary>People whose fires and roofs a fully wooded country can bear for ever, more or less.</summary>
    private const double WoodRoom = 5200.0;

    /// <summary>Share of the woods that many people would cut in a year.</summary>
    private const double Cutting = 0.0058;

    /// <summary>A wood is told as felled only if somebody had seen it stand.</summary>
    private const int LongEnough = 40;

    public string Name => "land";

    public Cadence Cadence => Cadence.Annual;

    public void Tick(WorldState world, Stamp now)
    {
        int year = now.Year;
        LandState land = world.Features.Land ??= new LandState();

        // The same reading of who shares which fields as the harvest itself is divided by.
        Hinterland hinterland = Hinterland.Survey(world);
        var uses = new DetMap<EntityId, Use>();
        foreach (Settlement town in world.Settlements)
        {
            if (!town.IsActive || town.Population <= 0) continue;
            uses[town.RegionId] = uses.GetOrDefault(town.RegionId, default).With(world, town, hinterland.ShareFor(world, town));
        }

        foreach ((EntityId id, _) in uses)
        {
            if (!land.Countries.ContainsKey(id))
            {
                land.Countries[id] = new Country(id, year, Crafts.HasTimber(world.Regions[id]));
            }
        }

        foreach ((EntityId id, Country country) in land.Countries)
        {
            Region region = world.Regions[id];
            Use use = uses.GetOrDefault(id, default);

            if (use.Town is not null)
            {
                country.LeftYear = null;
                country.GrownOver = false;
            }
            else country.LeftYear ??= year;

            WorkFields(world, country, region, use, year);
            if (country.Wooded) WorkWoods(world, country, region, use, year);
            GrowOver(world, country, year);
            country.Note(year);
        }
    }

    private static void WorkFields(WorldState world, Country country, Region region, Use use, int year)
    {
        // River silt and rain mend a field; cold and drought leave it as it is.
        double mending = 0.011 + (0.009 * region.Rainfall) + (0.008 * region.RiverAccess);
        if (region.Temperature < 4.0) mending *= 0.8;

        double wear = 0.0;
        if (use.Town is { } town)
        {
            // Slopes with nothing left on them wash away.
            double washing = country.Wooded ? 1.0 + ((1.0 - country.Woods) * (0.2 + region.Ruggedness)) : 1.0;
            wear = Wear * Math.Min(MostPressure, use.Pressure) * washing;
        }

        double soil = country.Soil;
        country.Soil = DetMath.Clamp(soil + (mending * soil * (1.0 - soil)) - (wear * soil), 0.05, 1.0);

        if (country.Soil >= Rested) country.Worn = false;
        if (country.Worn || country.Soil >= WornOut || use.Town is not { } hungry) return;

        country.Worn = true;
        country.WornYears.Add(year);
        world.Chronicle.Record(
            year,
            EventKind.FieldsWornOut,
            hungry.Id,
            obj: hungry.CivilizationId,
            location: region.Id,
            data: Chronicle.Data(("years", Chronicle.Years(year - country.SinceYear))),
            significance: hungry.Tier >= SettlementTier.Village ? Significance.Notable : Significance.Routine);
    }

    private static void WorkWoods(WorldState world, Country country, Region region, Use use, int year)
    {
        double growing = region.Biome switch
        {
            Biome.TropicalForest => 0.034,
            Biome.TemperateForest => 0.024,
            Biome.Taiga => 0.015,
            _ => 0.012 + (0.016 * region.Rainfall),
        };

        // A forest is much more wood than the copses of open country.
        double room = WoodRoom * (region.Biome is Biome.TemperateForest or Biome.TropicalForest or Biome.Taiga ? 1.6 : 0.8);

        // The last trees are far apart, steep to reach, or somebody's.
        double woods = country.Woods;
        double cut = Cutting * (use.Felling / room) * (woods / (woods + 0.12));
        country.Woods = DetMath.Clamp(woods + (growing * woods * (1.0 - woods)) - cut, 0.02, 1.0);

        if (country.BareSince is not null)
        {
            if (country.Woods >= LandState.Regrown) country.BareSince = null;
            return;
        }

        if (country.Woods >= LandState.Bare) return;

        country.BareSince = year;
        country.FelledYears.Add(year);
        if (use.Town is not { } town) return;

        world.Chronicle.Record(
            year,
            EventKind.LastWoodFelled,
            region.Id,
            obj: town.CivilizationId,
            location: town.Id,
            data: Chronicle.Data(("use", use.Purpose)),
            significance: year - country.SinceYear >= LongEnough ? Significance.Notable : Significance.Routine);
    }

    /// <summary>Told once for each time people left, and only of country they had marked.</summary>
    private static void GrowOver(WorldState world, Country country, int year)
    {
        if (country.GrownOver || country.LeftYear is not int left) return;

        bool marked = country.FelledYears.Count > 0 || country.WornYears.Count > 0;
        if (country.Soil < 0.85 || (country.Wooded && country.Woods < 0.80)) return;

        country.GrownOver = true;
        if (!marked || year - left < 20) return;

        world.Chronicle.Record(
            year,
            EventKind.CountryGrownOver,
            country.RegionId,
            data: Chronicle.Data(("years", Chronicle.Years(year - left)), ("over", country.Wooded ? "forest" : "grass")));
    }

    /// <summary>What a region's people ask of it in a year.</summary>
    /// <param name="Town">The largest town there, or null where nobody lives.</param>
    /// <param name="Pressure">People for each one the fields within their reach would feed, the worst off town's.</param>
    /// <param name="Felling">People's worth of wood, trades that burn it counting for more.</param>
    private readonly record struct Use(Settlement? Town, double Pressure, double Felling)
    {
        /// <summary>What the wood mostly went to, in the words of the chronicle.</summary>
        public string Purpose => Town switch
        {
            { Specialization: SettlementSpecialization.Mining } => "the smelters",
            { } town when town.Holds(Craft.Shipwright) => "ships",
            { Specialization: SettlementSpecialization.Crafts } => "the workshops",
            { Specialization: SettlementSpecialization.Farming or SettlementSpecialization.Pastoral } => "new fields",
            _ => "fuel and timber",
        };

        public Use With(WorldState world, Settlement town, double landShare)
        {
            Culture culture = world.CultureOf(world.Civilizations[town.CivilizationId]);
            double feeds = (DetMath.IntPow(culture.FertilityOf(world.Regions[town.RegionId]), 2)
                * PopulationSystem.CapacityFromFertility * landShare) + Gardens;

            // A town known for something else buys part of its bread.
            double bread = DetMath.Lerp(0.45, 1.0, Specializations.FertilityWeight(town.Specialization)
                / Specializations.FertilityWeight(SettlementSpecialization.Farming));
            double wood = town.Specialization switch
            {
                SettlementSpecialization.Mining => 2.2,
                SettlementSpecialization.Crafts => 1.4,
                _ => 1.0,
            };
            if (town.Holds(Craft.Shipwright)) wood += 0.4;

            return new Use(
                Town is null || town.Population > Town.Population ? town : Town,
                Math.Max(Pressure, town.Population * bread / feeds),
                Felling + (town.Population * wood));
        }
    }
}
