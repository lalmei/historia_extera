using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.World;
using Xunit;
using Xunit.Abstractions;

namespace HistoryEngine.Tests;

/// <summary>
/// The miller (#269): grain is ground where it meets power — falling water anywhere, or a horse in a
/// town that can feed one — and nowhere else.
/// </summary>
public sealed class MillerTests
{
    private static readonly ulong[] Panel = { 2, 7, 11, 42, 99 };

    private readonly ITestOutputHelper _out;

    public MillerTests(ITestOutputHelper output) => _out = output;

    /// <summary>
    /// The power gate: no grain, no mill; grain and falling water, a mill at any tier; grain and
    /// no fall, a smaller horse mill in a town and none in a village.
    /// </summary>
    [Fact]
    public void AMillTurnsOnFallingWaterOrOnAHorseInATown()
    {
        double water = Crafts.Weight(Craft.Miller, Open(SettlementTier.Village));
        double waterTown = Crafts.Weight(Craft.Miller, Open(SettlementTier.Town));
        double horse = Crafts.Weight(Craft.Miller, Open(SettlementTier.Town) with { WaterPower = false });

        Assert.True(water > 0.0, "a village with grain and falling water keeps no miller");
        Assert.Equal(water, waterTown);
        Assert.True(horse > 0.0, "a town with grain and no fall keeps no miller");
        Assert.Equal(water * Crafts.HorseMill, horse, 9);

        Assert.Equal(0.0, Crafts.Weight(Craft.Miller, Open(SettlementTier.Village) with { WaterPower = false }));
        Assert.Equal(0.0, Crafts.Weight(Craft.Miller, Open(SettlementTier.City) with { Grain = false }));
    }

    /// <summary>
    /// Across the panel, millers stand exactly where grain and power coincide, both kinds of mill
    /// occur, and the trade is practised.
    /// </summary>
    /// <remarks>
    /// The gate is asked of the finished world rather than of each binding: grain may come one
    /// route away and roads close, so the town a miller was bound in may no longer grow or reach
    /// grain — the reason <c>CraftTests.AssignmentNeverPicksACraftThePlaceCannotSupport</c>
    /// re-decides instead of inspecting.
    /// </remarks>
    [Fact]
    public void MillersStandWhereGrainAndPowerCoincide()
    {
        int waterMills = 0, horseMills = 0, recorded = 0, guildsmen = 0;

        foreach (ulong seed in Panel)
        {
            WorldState world = HistoryRun.Execute(TestWorlds.Standard(seed)).World;
            int seedWater = 0, seedHorse = 0, seedRecorded = 0, seedGuildsmen = 0;
            long company = 0;

            foreach (Settlement settlement in world.Settlements)
            {
                if (!settlement.IsActive) continue;

                Crafts.Supply supply = Crafts.SupplyAt(world, settlement);
                bool powered = supply.WaterPower || supply.Tier >= SettlementTier.Town;
                // And a carpenter for the wheel and the gearing (#258's row in Requires).
                bool wright = Crafts.Weight(Craft.Carpenter, supply) > 0.0;
                Assert.Equal(supply.Grain && powered && wright, Crafts.Supports(world, settlement, Craft.Miller));

                if (!Crafts.Supports(world, settlement, Craft.Miller)) continue;
                if (supply.WaterPower) seedWater++;
                else seedHorse++;
                company += Crafts.Practitioners(world, settlement, Craft.Miller);
            }

            foreach (HistoryEvent entry in world.Chronicle.Events)
            {
                if (entry.Kind != EventKind.CraftTaken) continue;
                seedGuildsmen++;
                if (world.Figures[entry.Subject].Craft == Craft.Miller) seedRecorded++;
            }

            _out.WriteLine(
                $"seed {seed,3}: water mills {seedWater,3}, horse mills {seedHorse,3}, company {company,5}, "
                + $"millers recorded {seedRecorded,3} of {seedGuildsmen} bound ({(double)seedRecorded / Math.Max(1, seedGuildsmen):P1})");

            waterMills += seedWater;
            horseMills += seedHorse;
            recorded += seedRecorded;
            guildsmen += seedGuildsmen;
        }

        _out.WriteLine($"panel: water mills {waterMills}, horse mills {horseMills}, millers {recorded} of {guildsmen}");

        Assert.True(waterMills > 0, "no settlement on the panel kept a water mill");
        Assert.True(horseMills > 0, "no town on the panel kept a horse mill");
        Assert.True(recorded > 0, "the panel bound nobody to the mill");
    }

    /// <summary>A place that could keep every trade, at the given tier.</summary>
    private static Crafts.Supply Open(SettlementTier tier) => new(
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
        Shelter: true,
        Seagoing: true,
        SaltGround: true,
        Wealth: true,
        Connected: true,
        Goldwork: true,
        Sand: true,
        Glasswork: true,
        Shipwork: true);
}
