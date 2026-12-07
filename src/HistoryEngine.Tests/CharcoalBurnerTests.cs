using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.World;
using Xunit;
using Xunit.Abstractions;

namespace HistoryEngine.Tests;

/// <summary>
/// The charcoal burner (#265): colliers work where the woods are, and every fire-using trade
/// stands on what they burn — fully where the town has its own woods, thinly where the fuel is
/// carted in, and not at all where none reaches.
/// </summary>
public sealed class CharcoalBurnerTests
{
    private static readonly ulong[] Panel = { 2, 7, 11, 42, 99 };

    private static readonly Craft[] FireTrades = { Craft.Smith, Craft.Armourer, Craft.Potter, Craft.Glassblower };

    private readonly ITestOutputHelper _out;

    public CharcoalBurnerTests(ITestOutputHelper output) => _out = output;

    /// <summary>
    /// Each fire-using trade is worth less on carted fuel than on its own, and nothing without any.
    /// </summary>
    /// <remarks>
    /// Read off a supply with every other input open, so the only thing that differs between the
    /// three rows is where the fuel comes from.
    /// </remarks>
    [Fact]
    public void AFireTradeIsSmallerOnCartedFuelAndAbsentWithoutAny()
    {
        foreach (Craft craft in FireTrades)
        {
            double local = Crafts.Weight(craft, Open(Crafts.Fuel.Local));
            double carried = Crafts.Weight(craft, Open(Crafts.Fuel.Carried));
            double none = Crafts.Weight(craft, Open(Crafts.Fuel.None));

            Assert.True(local > 0.0, $"{craft} is not offered even on its own fuel");
            Assert.True(carried > 0.0, $"{craft} is not offered on carted fuel");
            Assert.True(carried < local, $"{craft} is no smaller on carted fuel ({carried} against {local})");
            Assert.Equal(0.0, none);
        }

        // The colliers are the woods' own trade: no wood under the town, no pits.
        Assert.True(Crafts.Weight(Craft.CharcoalBurner, Open(Crafts.Fuel.Local)) > 0.0);
        Assert.Equal(0.0, Crafts.Weight(Craft.CharcoalBurner, Open(Crafts.Fuel.Carried) with { Timber = false }));
    }

    /// <summary>
    /// Across the panel, every collier took the trade in wooded country, and an ore town that carts
    /// its fuel keeps fewer smiths for its size than an ore town in its own woods.
    /// </summary>
    /// <remarks>
    /// <para>The second is the acceptance the issue writes: an ore town with no timber is
    /// measurably worse at metalwork than one with both. Measured as the company the town's
    /// population implies (<see cref="Crafts.Practitioners"/>) per head, in the living towns at the
    /// end of each run, because a recorded smith is a thin sample of the company and a town's size
    /// is most of why it has more of them.</para>
    ///
    /// <para>Woods are a fact about a region and never change under a town, so the collier half
    /// can be asked of the finished world. The fuel half is not: roads close. That is why the
    /// comparison reads the towns as they stand at the end and the collier check reads only the
    /// ground.</para>
    /// </remarks>
    [Fact]
    public void CollierWorkTheWoodsAndCartedFuelMakesASmallerForge()
    {
        int colliers = 0;
        var towns = new int[3];
        var people = new long[3];
        var smiths = new long[3];

        foreach (ulong seed in Panel)
        {
            WorldState world = HistoryRun.Execute(TestWorlds.Standard(seed)).World;

            foreach (HistoryEvent entry in world.Chronicle.Events)
            {
                if (entry.Kind != EventKind.CraftTaken) continue;
                if (world.Figures[entry.Subject].Craft != Craft.CharcoalBurner) continue;

                Settlement town = world.Settlements[entry.Location];
                Assert.True(
                    Crafts.HasTimber(world.Regions[town.RegionId]),
                    $"seed {seed}: a charcoal burner was bound in {entry.Year} at {town.Name}, which has no woods");
                colliers++;
            }

            foreach (Settlement town in world.Settlements)
            {
                if (!town.IsActive) continue;

                Crafts.Supply supply = Crafts.SupplyAt(world, town);
                if (!supply.Ore) continue;

                int fuel = (int)supply.Fuel;
                towns[fuel]++;
                people[fuel] += town.Population;
                smiths[fuel] += Crafts.Practitioners(world, town, Craft.Smith);
            }
        }

        double PerThousand(Crafts.Fuel fuel) =>
            people[(int)fuel] == 0 ? 0.0 : 1000.0 * smiths[(int)fuel] / people[(int)fuel];

        _out.WriteLine($"charcoal burners bound {colliers}");
        foreach (Crafts.Fuel fuel in new[] { Crafts.Fuel.Local, Crafts.Fuel.Carried, Crafts.Fuel.None })
        {
            _out.WriteLine(
                $"ore towns, fuel {fuel,-8}: {towns[(int)fuel],4} towns, {people[(int)fuel],8} people, "
                + $"{PerThousand(fuel):F2} smiths per thousand");
        }

        Assert.True(colliers > 0, "the panel bound nobody to the charcoal pits");
        Assert.True(towns[(int)Crafts.Fuel.Local] > 0, "no ore town in the panel had woods of its own");
        Assert.True(towns[(int)Crafts.Fuel.Carried] > 0, "no ore town in the panel carted its fuel");
        Assert.Equal(0, smiths[(int)Crafts.Fuel.None]);
        Assert.True(
            PerThousand(Crafts.Fuel.Carried) < PerThousand(Crafts.Fuel.Local),
            "an ore town on carted fuel kept as many smiths for its size as one in its own woods");
    }

    /// <summary>A town that could keep every trade, but for the fuel.</summary>
    private static Crafts.Supply Open(Crafts.Fuel fuel) => new(
        Tier: SettlementTier.City,
        IsCapital: true,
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
        Shipwork: true);
}
