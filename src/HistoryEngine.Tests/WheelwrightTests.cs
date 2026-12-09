using HistoryEngine.Entities;
using HistoryEngine.World;
using Xunit;
using Xunit.Abstractions;

namespace HistoryEngine.Tests;

/// <summary>
/// The wheelwright (#268): a craft that stands on two others, kept where roads meet or a market
/// is held, and a market that cannot keep one is short of a craft its trade needs.
/// </summary>
public sealed class WheelwrightTests
{
    private static readonly ulong[] Panel = { 2, 7, 11, 42, 99 };

    private readonly ITestOutputHelper _out;

    public WheelwrightTests(ITestOutputHelper output) => _out = output;

    /// <summary>
    /// The wheelwright needs the carpenter and the smith both, and falls with either of them
    /// whatever else the town has.
    /// </summary>
    [Fact]
    public void AWheelwrightNeedsBothTimberAndMetalwork()
    {
        Assert.Equal(new[] { Craft.Carpenter, Craft.Smith }, Crafts.Requires(Craft.Wheelwright));

        Crafts.Supply town = Junction(SettlementTier.Town);
        Assert.True(Crafts.Weight(Craft.Wheelwright, town) > 0.0);

        // No iron: the smith falls, and the wheel with him, though the woods stand.
        Crafts.Supply noIron = town with { Ore = false };
        Assert.True(Crafts.Weight(Craft.Carpenter, noIron) > 0.0);
        Assert.Equal(0.0, Crafts.Weight(Craft.Smith, noIron));
        Assert.Equal(0.0, Crafts.Weight(Craft.Wheelwright, noIron));

        // A hamlet at a crossroads: the smith stands, the carpenter does not (#258), so no wheel.
        Crafts.Supply hamlet = town with { Tier = SettlementTier.Hamlet };
        Assert.True(Crafts.Weight(Craft.Smith, hamlet) > 0.0);
        Assert.Equal(0.0, Crafts.Weight(Craft.Carpenter, hamlet));
        Assert.Equal(0.0, Crafts.Weight(Craft.Wheelwright, hamlet));

        // No wood in reach takes both: no fuel for the forge, no timber for the felloes.
        Assert.Equal(0.0, Crafts.Weight(Craft.Wheelwright, town with { Fuel = Crafts.Fuel.None, Timber = false }));
    }

    /// <summary>
    /// A crossroads village, a market town or a trading village keeps one; a plain village on a
    /// single road does not.
    /// </summary>
    [Fact]
    public void WheelwrightsStandAtJunctionsAndMarkets()
    {
        Assert.True(Crafts.Weight(Craft.Wheelwright, Junction(SettlementTier.Village)) > 0.0);
        Assert.True(Crafts.Weight(Craft.Wheelwright, Junction(SettlementTier.Town) with { Junction = false }) > 0.0);
        Assert.True(Crafts.Weight(
            Craft.Wheelwright, Junction(SettlementTier.Village) with { Junction = false, Market = true }) > 0.0);
        Assert.Equal(0.0, Crafts.Weight(Craft.Wheelwright, Junction(SettlementTier.Village) with { Junction = false }));
        Assert.Equal(0.0, Crafts.Weight(
            Craft.Wheelwright, Junction(SettlementTier.City) with { Junction = false, Connected = false }));
    }

    /// <summary>
    /// Across the panel, every wheelwright's town is a junction or a market town, and a trade
    /// town that cannot keep one carries the shortfall for it (#253) while one that can does not.
    /// </summary>
    [Fact]
    public void OverlandTradeIsShortWithoutAWheelwright()
    {
        Assert.Contains(Craft.Wheelwright, Specializations.RequiredCrafts(SettlementSpecialization.Trade));

        int wheelTowns = 0, junctions = 0, markets = 0, villages = 0;
        int tradeWith = 0, tradeWithout = 0;
        double shortWith = 0.0, shortWithout = 0.0;

        foreach (ulong seed in Panel)
        {
            WorldState world = HistoryRun.Execute(TestWorlds.Standard(seed)).World;

            foreach (Settlement town in world.Settlements)
            {
                if (!town.IsActive) continue;

                Crafts.Supply supply = Crafts.SupplyAt(world, town);
                bool keeps = Crafts.Supports(world, town, Craft.Wheelwright);
                if (keeps)
                {
                    wheelTowns++;
                    if (supply.Junction) junctions++;
                    if (supply.Market) markets++;
                    if (town.Tier < SettlementTier.Town) villages++;
                    Assert.True(supply.Junction || supply.Market, $"seed {seed}: {town.Name}");
                }

                if (town.Specialization != SettlementSpecialization.Trade) continue;

                double shortfall = Crafts.Shortfall(world, town);
                if (keeps)
                {
                    tradeWith++;
                    shortWith += shortfall;
                    Assert.True(shortfall <= 0.5, $"seed {seed}: {town.Name} keeps its wheelwright and is short {shortfall}");
                }
                else
                {
                    tradeWithout++;
                    shortWithout += shortfall;
                    Assert.True(shortfall >= 0.5, $"seed {seed}: {town.Name} lacks a wheelwright and is short {shortfall}");
                }
            }
        }

        _out.WriteLine(
            $"wheelwright towns {wheelTowns}: {junctions} junctions, {markets} markets, {villages} below town tier");
        _out.WriteLine(
            $"trade towns keeping one {tradeWith} (mean shortfall {shortWith / Math.Max(1, tradeWith):F2}), "
            + $"without {tradeWithout} (mean shortfall {shortWithout / Math.Max(1, tradeWithout):F2})");

        Assert.True(wheelTowns > 0, "no wheelwright anywhere in the panel");
        Assert.True(tradeWith > 0, "no trade town in the panel keeps a wheelwright");
        Assert.True(tradeWithout > 0, "every trade town keeps a wheelwright, so the requirement never bites");
    }

    /// <summary>A crossroads with iron and its own woods, at the given size.</summary>
    private static Crafts.Supply Junction(SettlementTier tier) => new(
        Tier: tier,
        IsCapital: false,
        Ore: true,
        Fuel: Crafts.Fuel.Local,
        Stone: true,
        Timber: true,
        Wool: true,
        Hides: true,
        Grain: true,
        Clay: true,
        WaterPower: true,
        Shelter: false,
        Seagoing: false,
        SaltGround: false,
        Wealth: tier >= SettlementTier.Town,
        Connected: true,
        Goldwork: false,
        Sand: false,
        Glasswork: false,
        Shipwork: false,
        Junction: true,
        Market: tier >= SettlementTier.Town);
}
