using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Systems;
using HistoryEngine.Terrain;
using HistoryEngine.World;
using Xunit;
using Xunit.Abstractions;

namespace HistoryEngine.Tests;

/// <summary>
/// The salter (#272): salt is made only where a warm dry coast or brine-bearing ground allows it,
/// a fishing town's catch stands on salt reaching it, and a salt town is a reason for a route.
/// </summary>
public sealed class SalterTests
{
    private static readonly ulong[] Panel = { 2, 7, 11, 42, 99 };

    private readonly ITestOutputHelper _out;

    public SalterTests(ITestOutputHelper output) => _out = output;

    /// <summary>
    /// A salter is offered only on salt ground, and salt ground is a warm dry coast or dry
    /// brine-bearing country, read in degrees.
    /// </summary>
    /// <remarks>
    /// The cold dry coast is the case the gate used to get wrong: it read
    /// <see cref="Region.Temperature"/>, which is in degrees, as if it were a share, and put pans on
    /// any coast a degree above freezing. Salt carried in by road makes no salter either: the pans
    /// stay where the sun is.
    /// </remarks>
    [Fact]
    public void SaltIsMadeOnlyWhereTheClimateOrTheGeologyAllows()
    {
        Assert.True(Crafts.Weight(Craft.Salter, Open()) > 0.0);
        Assert.Equal(0.0, Crafts.Weight(Craft.Salter, Open() with { SaltGround = false }));
        Assert.Equal(0.0, Crafts.Weight(Craft.Salter, Open() with { SaltGround = false, SaltReaches = true }));

        // Pans: a coast warm and dry enough to evaporate.
        Assert.True(Crafts.HasSaltGround(Ground(coastal: true, temperature: 18.0, rainfall: 0.30, geology: 0.1)));
        Assert.False(Crafts.HasSaltGround(Ground(coastal: true, temperature: 5.0, rainfall: 0.30, geology: 0.1)));
        Assert.False(Crafts.HasSaltGround(Ground(coastal: true, temperature: 18.0, rainfall: 0.70, geology: 0.1)));
        Assert.False(Crafts.HasSaltGround(Ground(coastal: false, temperature: 18.0, rainfall: 0.30, geology: 0.1)));

        // Springs: brine-bearing geology in country dry enough to keep it, warm or not.
        Assert.True(Crafts.HasSaltGround(Ground(coastal: false, temperature: 2.0, rainfall: 0.25, geology: 0.70)));
        Assert.False(Crafts.HasSaltGround(Ground(coastal: false, temperature: 2.0, rainfall: 0.60, geology: 0.70)));
    }

    /// <summary>
    /// Across the panel every salter was bound on salt ground, and a town's salt company exists
    /// exactly where the ground allows.
    /// </summary>
    [Fact]
    public void EverySalterWorksSaltGround()
    {
        int bound = 0, saltTowns = 0, saltless = 0;

        foreach (ulong seed in Panel)
        {
            WorldState world = HistoryRun.Execute(TestWorlds.Standard(seed)).World;

            foreach (HistoryEvent entry in world.Chronicle.Events)
            {
                if (entry.Kind != EventKind.CraftTaken) continue;
                if (world.Figures[entry.Subject].Craft != Craft.Salter) continue;

                Settlement town = world.Settlements[entry.Location];
                Assert.True(
                    Crafts.HasSaltGround(world.Regions[town.RegionId]),
                    $"seed {seed}: a salter was bound in {entry.Year} at {town.Name}, which has no salt ground");
                bound++;
            }

            foreach (Settlement town in world.Settlements)
            {
                if (!town.IsActive) continue;

                bool ground = Crafts.HasSaltGround(world.Regions[town.RegionId]);
                int company = Crafts.Practitioners(world, town, Craft.Salter);
                Assert.Equal(ground, company > 0);

                if (ground) saltTowns++;
                else saltless++;
            }
        }

        _out.WriteLine($"salters bound {bound}; living towns on salt ground {saltTowns}, without {saltless}");
        Assert.True(saltTowns > 0, "no living town in the panel stands on salt ground");
        Assert.True(saltless > 0, "every living town in the panel stands on salt ground");
    }

    /// <summary>
    /// A fishing town on no salt ground keeps its catch while a salt town is one route away, loses
    /// yield when the routes close, and gets it back when they reopen; one on salt ground keeps it
    /// with no road at all.
    /// </summary>
    /// <remarks>
    /// The #253 machinery, exercised as <c>CraftRequirementTests</c> exercises the forge: the town
    /// is made a fishing town for the question and its routes are cut and restored. Seed 11 is the
    /// panel world with the most salt in it.
    /// </remarks>
    [Fact]
    public void AFishingTownsCatchNeedsSaltToReachIt()
    {
        Assert.True(Crafts.Serves(Craft.Salter, Open() with { SaltGround = false, SaltReaches = true }));
        Assert.False(Crafts.Serves(Craft.Salter, Open() with { SaltGround = true, SaltReaches = false }));
        Assert.Contains(Craft.Salter, Specializations.RequiredCrafts(SettlementSpecialization.Fishing));

        WorldState world = HistoryRun.Execute(TestWorlds.Standard(11)).World;

        int carried = 0, own = 0;
        foreach (Settlement settlement in world.Settlements)
        {
            if (!settlement.IsActive) continue;

            List<TradeRoute> routes = TradeRoutes.From(world, settlement.Id).ToList();
            bool ground = Crafts.HasSaltGround(world.Regions[settlement.RegionId]);

            SettlementSpecialization trade = settlement.Specialization;
            settlement.Specialization = SettlementSpecialization.Fishing;
            try
            {
                double connected = Crafts.Shortfall(world, settlement);
                foreach (TradeRoute route in routes) route.EndedYear = world.EndYear;
                double cut = Crafts.Shortfall(world, settlement);
                double cutCapacity = Capacity(world, settlement, cut);
                foreach (TradeRoute route in routes) route.EndedYear = null;
                double restored = Crafts.Shortfall(world, settlement);

                Assert.Equal(connected, restored);

                if (ground)
                {
                    Assert.Equal(0.0, connected);
                    Assert.Equal(0.0, cut);
                    own++;
                    continue;
                }

                // A cold coast keeps its catch in the wind, road or none: see the test below.
                if (Crafts.DriesInTheWind(world.Regions[settlement.RegionId]))
                {
                    Assert.Equal(0.0, cut);
                    continue;
                }

                // Cut off, a saltless town has no salt whatever it had before.
                Assert.Equal(1.0, cut);
                if (connected > 0.0) continue;

                Assert.True(
                    cutCapacity < Capacity(world, settlement, restored),
                    $"{settlement.Name}: losing its salt cost its catch nothing");
                carried++;
            }
            finally
            {
                settlement.Specialization = trade;
            }
        }

        _out.WriteLine($"fishing on own salt {own}, on salt carried one route {carried}");
        Assert.True(own > 0, "no living town in seed 11 stands on salt ground");
        Assert.True(carried > 0, "no saltless town in seed 11 had a salt town one route away");
    }

    /// <summary>
    /// A fishing town on a cold coast with no salt in reach carries no shortfall, because its catch
    /// dries in the wind; one on a warm coast with no salt carries the whole of it.
    /// </summary>
    /// <remarks>
    /// The stockfish rule, the follow-up #272 named. Every living coastal town in seed 11 that does
    /// not stand on salt ground is made a fishing town for the question and cut off from its
    /// routes, so no salt reaches any of them and only the climate is left to decide. Seed 11 is
    /// the panel world with settled coasts on both sides of the line.
    /// </remarks>
    [Fact]
    public void AColdCoastKeepsItsCatchWithoutSalt()
    {
        Assert.True(Crafts.DriesInTheWind(Ground(coastal: true, temperature: 2.0, rainfall: 0.50, geology: 0.1)));
        Assert.True(Crafts.DriesInTheWind(Ground(coastal: true, temperature: -8.0, rainfall: 0.70, geology: 0.1)));
        Assert.False(Crafts.DriesInTheWind(Ground(coastal: true, temperature: 15.0, rainfall: 0.50, geology: 0.1)));
        Assert.False(Crafts.DriesInTheWind(Ground(coastal: false, temperature: 2.0, rainfall: 0.50, geology: 0.1)));

        Crafts.Supply saltless = Open() with { SaltGround = false, SaltReaches = false };
        Assert.True(Crafts.Serves(Craft.Salter, saltless with { WindDries = true }));
        Assert.False(Crafts.Serves(Craft.Salter, saltless with { WindDries = false }));

        WorldState world = HistoryRun.Execute(TestWorlds.Standard(11)).World;

        int cold = 0, warm = 0;
        foreach (Settlement settlement in world.Settlements)
        {
            if (!settlement.IsActive) continue;

            Region region = world.Regions[settlement.RegionId];
            if (!region.IsCoastal || Crafts.HasSaltGround(region)) continue;

            List<TradeRoute> routes = TradeRoutes.From(world, settlement.Id).Where(r => r.EndedYear is null).ToList();
            SettlementSpecialization trade = settlement.Specialization;
            settlement.Specialization = SettlementSpecialization.Fishing;
            try
            {
                foreach (TradeRoute route in routes) route.EndedYear = world.EndYear;
                Assert.False(Crafts.SupplyAt(world, settlement).SaltReaches);

                double shortfall = Crafts.Shortfall(world, settlement);
                if (Crafts.DriesInTheWind(region))
                {
                    Assert.True(
                        shortfall == 0.0,
                        $"{settlement.Name} at {region.Temperature:F1} °C: a cold coast's catch fell short without salt");
                    cold++;
                }
                else
                {
                    Assert.True(
                        shortfall == 1.0,
                        $"{settlement.Name} at {region.Temperature:F1} °C: a warm coast's catch kept without salt");
                    warm++;
                }
            }
            finally
            {
                foreach (TradeRoute route in routes) route.EndedYear = null;
                settlement.Specialization = trade;
            }
        }

        _out.WriteLine($"saltless coasts: {cold} cold, {warm} warm");
        Assert.True(cold > 0, "no living saltless town in seed 11 stands on a cold coast");
        Assert.True(warm > 0, "no living saltless town in seed 11 stands on a warm coast");
    }

    /// <summary>
    /// A salt town and a saltless one form routes they would not form without the salt, and no
    /// other pair is rescored.
    /// </summary>
    /// <remarks>
    /// Measured on the same finished world, with and without the salt term, so the answer is the
    /// term's own and not a history that diverged: every pair either end of which has trade
    /// capacity, scored as <see cref="TradeRouteSystem"/> scores a candidate.
    /// </remarks>
    [Fact]
    public void ASaltSourceDrawsRoutesThatWouldNotOtherwiseForm()
    {
        int withSalt = 0, without = 0, fishingWith = 0, fishingWithout = 0;

        foreach (ulong seed in Panel)
        {
            WorldState world = HistoryRun.Execute(TestWorlds.Standard(seed)).World;
            bool[] yards = TradeRouteSystem.Yards(world);
            List<Settlement> towns = world.Settlements
                .Where(s => s.IsActive && TradeRouteSystem.Capacity(s) > 0)
                .ToList();

            for (int i = 0; i < towns.Count; i++)
            {
                for (int j = i + 1; j < towns.Count; j++)
                {
                    Settlement a = towns[i];
                    Settlement b = towns[j];
                    double salt = TradeRouteSystem.Salt(world, a, b);
                    double scored = TradeRouteSystem.Strength(world, a, b, yards);
                    double unsalted = TradeRouteSystem.Strength(world, a, b, yards, saltWeight: 0.0);

                    bool saltA = Crafts.HasSaltGround(world.Regions[a.RegionId]);
                    bool saltB = Crafts.HasSaltGround(world.Regions[b.RegionId]);
                    Assert.Equal(saltA != saltB, salt > 0.0);

                    if (salt <= 0.0)
                    {
                        Assert.Equal(unsalted, scored);
                        continue;
                    }

                    bool fishing = salt >= 1.0;
                    if (scored >= TradeRouteSystem.FormationThreshold)
                    {
                        withSalt++;
                        if (fishing) fishingWith++;
                    }

                    if (unsalted >= TradeRouteSystem.FormationThreshold)
                    {
                        without++;
                        if (fishing) fishingWithout++;
                    }
                }
            }
        }

        _out.WriteLine(
            $"salt pairs worth a route: {without} without the term, {withSalt} with it; "
            + $"to a fishing town {fishingWithout} -> {fishingWith}");
        Assert.True(without > 0, "no salt pair in the panel was worth a route even before the term");
        Assert.True(withSalt > without, "the salt term made no pair worth a route that was not already");
    }

    private static double Capacity(WorldState world, Settlement settlement, double shortfall)
    {
        Civilization civilization = world.Civilizations[settlement.CivilizationId];
        return PopulationSystem.CapacityOf(
            world, civilization, world.CultureOf(civilization), settlement,
            world.Regions[settlement.RegionId], 0.5, 1.0, 1.0, shortfall);
    }

    private static Region Ground(bool coastal, double temperature, double rainfall, double geology) => new(
        new EntityId(EntityKind.Region, 0),
        new TerrainBounds(0, 0, 128, 128),
        Biome.Steppe,
        fertility: 0.4,
        meanHeight: 120.0,
        rainfall: rainfall,
        temperature: temperature,
        geologicActivity: geology,
        isLand: true,
        hasRiver: false,
        isCoastal: coastal,
        riverAccess: 0.0,
        harbourQuality: coastal ? 0.3 : 0.0,
        ruggedness: 0.2);

    /// <summary>A town that could keep every trade, on salt ground.</summary>
    private static Crafts.Supply Open() => new(
        Tier: SettlementTier.City,
        IsCapital: true,
        Ore: true,
        Fuel: Crafts.Fuel.Local,
        Stone: true,
        Timber: true,
        Wool: true,
        Hides: true,
        Grain: true,
        Clay: true,
        WaterPower: true,
        Shelter: true,
        Seagoing: true,
        SaltGround: true,
        Wealth: true,
        Connected: true,
        Goldwork: true,
        Sand: true,
        Glasswork: true,
        Shipwork: true,
        SaltReaches: true);
}
