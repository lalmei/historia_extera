using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Terrain;
using HistoryEngine.World;
using Xunit;
using Xunit.Abstractions;

namespace HistoryEngine.Tests;

/// <summary>
/// The carpenter (#258): timber is a stated rule over the biome, carpenters stand wherever it
/// reaches a village, and the crafts that work timber cannot run without them.
/// </summary>
public sealed class CarpenterTests
{
    private static readonly ulong[] Panel = { 2, 7, 11, 42, 99 };

    private readonly ITestOutputHelper _out;

    public CarpenterTests(ITestOutputHelper output) => _out = output;

    /// <summary>The timber rule, clause by clause, on regions built for the purpose.</summary>
    [Fact]
    public void TimberIsReadOffTheBiomeByAStatedRule()
    {
        // Forest is timber, however dry and cold: the boreal edge the old rule refused.
        Assert.True(Crafts.HasTimber(RegionOf(Biome.Taiga, rainfall: 0.26, temperature: -1.5)));
        Assert.True(Crafts.HasTimber(RegionOf(Biome.TemperateForest, rainfall: 0.60, temperature: 10.0)));
        Assert.True(Crafts.HasTimber(RegionOf(Biome.TropicalForest, rainfall: 0.50, temperature: 24.0)));

        // Above the tree line, or on frozen ground, there is none whatever the numbers say.
        Assert.False(Crafts.HasTimber(RegionOf(Biome.Alpine, rainfall: 0.70, temperature: 4.0)));
        Assert.False(Crafts.HasTimber(RegionOf(Biome.Tundra, rainfall: 0.70, temperature: 4.0)));
        Assert.False(Crafts.HasTimber(RegionOf(Biome.Glacier, rainfall: 0.70, temperature: 4.0)));

        // Anywhere else the rain and the warmth decide: parkland, the wetter savanna, a warm marsh.
        Assert.True(Crafts.HasTimber(RegionOf(Biome.Grassland, rainfall: 0.40, temperature: 12.0)));
        Assert.True(Crafts.HasTimber(RegionOf(Biome.Savanna, rainfall: 0.42, temperature: 24.0)));
        Assert.False(Crafts.HasTimber(RegionOf(Biome.Savanna, rainfall: 0.30, temperature: 24.0)));
        Assert.True(Crafts.HasTimber(RegionOf(Biome.Wetland, rainfall: 0.90, temperature: 8.0)));
        Assert.False(Crafts.HasTimber(RegionOf(Biome.Wetland, rainfall: 0.90, temperature: -1.0)));
        Assert.False(Crafts.HasTimber(RegionOf(Biome.Steppe, rainfall: 0.30, temperature: 12.0)));
        Assert.False(Crafts.HasTimber(RegionOf(Biome.Desert, rainfall: 0.10, temperature: 25.0)));
    }

    /// <summary>
    /// A village with timber in reach keeps carpenters, fewer where the wood is carted in, none
    /// where none reaches, and a hamlet keeps none as a recorded trade.
    /// </summary>
    [Fact]
    public void CarpentersStandWhereTimberReachesAVillage()
    {
        double local = Crafts.Weight(Craft.Carpenter, Open(Crafts.Fuel.Local));
        double carried = Crafts.Weight(Craft.Carpenter, Open(Crafts.Fuel.Carried));

        Assert.True(local > 0.0);
        Assert.True(carried > 0.0, "a village one route from the woods keeps no carpenter");
        Assert.True(carried < local, "carted timber keeps as many carpenters as the woods' own");
        Assert.Equal(0.0, Crafts.Weight(Craft.Carpenter, Open(Crafts.Fuel.None)));
        Assert.Equal(0.0, Crafts.Weight(Craft.Carpenter, Open(Crafts.Fuel.Local) with { Tier = SettlementTier.Hamlet }));
    }

    /// <summary>
    /// The crafts that work timber fall with the carpenter, whichever way he falls: no wood in
    /// reach, or a place too small to keep one.
    /// </summary>
    [Fact]
    public void TimberCraftsCannotRunWithoutACarpenter()
    {
        foreach (Craft craft in new[] { Craft.Cooper, Craft.Shipwright, Craft.Miller, Craft.Wheelwright })
        {
            Assert.Contains(Craft.Carpenter, Crafts.Requires(craft));
            Assert.True(Crafts.Weight(craft, Open(Crafts.Fuel.Local)) > 0.0, $"{craft} is not offered in an open town");

            Crafts.Supply treeless = Open(Crafts.Fuel.None);
            Crafts.Supply hamlet = Open(Crafts.Fuel.Local) with { Tier = SettlementTier.Hamlet };
            Assert.Equal(0.0, Crafts.Weight(craft, treeless));
            Assert.Equal(0.0, Crafts.Weight(craft, hamlet));
        }
    }

    /// <summary>
    /// Across the panel, every village or larger with timber in reach keeps carpenters, and none
    /// without it does; the share of settlements lacking timber is reported.
    /// </summary>
    [Fact]
    public void CarpentersExistWhereverTimberReachesAVillage()
    {
        int reached = 0, lacking = 0, settlements = 0, own = 0;

        foreach (ulong seed in Panel)
        {
            WorldState world = HistoryRun.Execute(TestWorlds.Standard(seed)).World;
            int seedLacking = 0, seedSettlements = 0;

            foreach (Settlement town in world.Settlements)
            {
                if (!town.IsActive) continue;

                Crafts.Supply supply = Crafts.SupplyAt(world, town);
                settlements++;
                seedSettlements++;
                if (supply.Timber) own++;
                if (!supply.TimberInReach)
                {
                    lacking++;
                    seedLacking++;
                }

                if (town.Tier < SettlementTier.Village) continue;

                bool keeps = Crafts.Supports(world, town, Craft.Carpenter)
                             && Crafts.Practitioners(world, town, Craft.Carpenter) > 0;
                Assert.Equal(supply.TimberInReach, keeps);
                if (keeps) reached++;
            }

            _out.WriteLine($"seed {seed}: {seedLacking} of {seedSettlements} settlements lack timber");
        }

        _out.WriteLine(
            $"panel: {settlements} settlements, {own} on their own woods, {lacking} with none in reach "
            + $"({(double)lacking / settlements:P1}); {reached} villages or larger keep carpenters");

        Assert.True(reached > 0, "no village in the panel keeps a carpenter");
        Assert.True(lacking > 0, "every settlement in the panel has timber, so the rule is never tested");
    }

    private static Region RegionOf(Biome biome, double rainfall, double temperature) => new(
        new EntityId(EntityKind.Region, 0),
        new TerrainBounds(0, 0, 128, 128),
        biome,
        fertility: 0.5,
        meanHeight: 200.0,
        rainfall: rainfall,
        temperature: temperature,
        geologicActivity: 0.2,
        isLand: true,
        hasRiver: false,
        isCoastal: false,
        riverAccess: 0.0,
        harbourQuality: 0.0,
        ruggedness: 0.1);

    /// <summary>A town that could keep every trade, but for where its wood comes from.</summary>
    private static Crafts.Supply Open(Crafts.Fuel fuel) => new(
        Tier: SettlementTier.Town,
        IsCapital: false,
        Ore: true,
        Fuel: fuel,
        Stone: true,
        Timber: fuel == Crafts.Fuel.Local,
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
        Junction: true,
        Market: true);
}
