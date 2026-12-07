using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.World;
using Xunit;
using Xunit.Abstractions;

namespace HistoryEngine.Tests;

/// <summary>
/// The weaver (#261): the loom stands on a wool or flax hinterland, the garments a cloth town is
/// known for name the weaver who made them, and a town whose wool came down one road loses the
/// trade the year that road closes.
/// </summary>
public sealed class WeaverTests
{
    private static readonly ulong[] Panel = { 2, 7, 11, 42, 99 };

    private readonly ITestOutputHelper _out;

    public WeaverTests(ITestOutputHelper output) => _out = output;

    /// <summary>With every other input at hand, a town with no wool or flax keeps no weaver.</summary>
    [Fact]
    public void WoolIsTheLoomsGate()
    {
        Crafts.Supply open = Open();

        Assert.True(Crafts.Weight(Craft.Weaver, open) > 0.0);
        Assert.Equal(0.0, Crafts.Weight(Craft.Weaver, open with { Wool = false }));

        // A craft town is a cloth town (#253): without the fleece it is short of all it requires.
        Assert.Equal(new[] { Craft.Weaver }, Specializations.RequiredCrafts(SettlementSpecialization.Crafts));
    }

    /// <summary>
    /// Every garment the panel made names its maker, and the maker is a weaver of the town it was
    /// made in.
    /// </summary>
    /// <remarks>
    /// <see cref="Systems.ArtifactSystem"/> asks for a garment only where the town can keep a loom,
    /// which is the same gate the levy reads, so a garment with nobody's name on it would mean
    /// the two had come apart.
    /// </remarks>
    [Fact]
    public void EveryGarmentNamesTheWeaverWhoMadeIt()
    {
        int garments = 0;

        foreach (ulong seed in Panel)
        {
            WorldState world = HistoryRun.Execute(TestWorlds.Standard(seed)).World;

            foreach (Artifact artifact in world.Artifacts)
            {
                if (artifact.Kind != ArtifactKind.Clothing) continue;
                garments++;

                Assert.False(artifact.CreatorId.IsNone, $"seed {seed}: {artifact.Name} names no maker");

                Figure maker = world.Figures[artifact.CreatorId];
                Assert.Equal(Craft.Weaver, maker.Craft);
                Assert.Equal(CraftGrade.Master, maker.Grades.Last(step => step.Year <= artifact.CreatedYear).Grade);
            }
        }

        _out.WriteLine($"garments on the panel at 300 years: {garments}");
        Assert.True(garments > 0, "no town on the panel made a garment");
    }

    /// <summary>
    /// A town whose wool reached it only from a herding neighbour keeps no weaver, raises none, and
    /// is short of what a craft town requires, from the year the road to that neighbour closes.
    /// </summary>
    /// <remarks>
    /// <para>The stated number of years is none. The gate is read wherever it is asked — an
    /// indenture, a levy, the choice of what a town makes — so the company the population implies
    /// and every new apprenticeship go at once. The weavers already in the record keep their trade
    /// for life (<see cref="Crafts"/>), and the last of them is gone within a working lifetime.</para>
    ///
    /// <para>Closing the road is what a herding neighbour's abandonment does
    /// (<see cref="Systems.TradeRouteSystem"/>), and what a war that closes the way does. The test
    /// closes every road to a herding town and reads the gate again, then reopens them.</para>
    /// </remarks>
    [Fact]
    public void LosingTheWoolHinterlandEndsTheLoomAtOnce()
    {
        int dependent = 0, independent = 0;

        // The panel first, then further worlds only while none has turned up. A weaving town that
        // leans on a herding neighbour is one whose own ground grows no wool at all — wool is on
        // mixed farms, grassland and wet river ground as well — so whether the five panel worlds
        // happen to end with one is the history's luck, and every craft that moves the history
        // moves it. The claim is about the gate, not about which seed shows it.
        foreach (ulong seed in Panel.Concat(Enumerable.Range(100, 40).Select(i => (ulong)i)))
        {
            if (dependent > 0 && !Panel.Contains(seed)) break;

            WorldState world = HistoryRun.Execute(TestWorlds.Standard(seed)).World;
            int year = world.Year;

            foreach (Settlement town in world.Settlements)
            {
                if (!town.IsActive || town.Specialization == SettlementSpecialization.Pastoral) continue;
                if (!Crafts.Supports(world, town, Craft.Weaver)) continue;

                var cut = new List<TradeRoute>();
                foreach (TradeRoute route in TradeRoutes.From(world, town.Id))
                {
                    Settlement other = world.Settlements[route.Other(town.Id)];
                    if (other.Specialization == SettlementSpecialization.Pastoral) cut.Add(route);
                }

                if (cut.Count == 0) continue;

                foreach (TradeRoute route in cut) route.EndedYear = year;

                try
                {
                    if (Crafts.Supports(world, town, Craft.Weaver))
                    {
                        // Wool of its own, or flax: the herding road was not what it stood on.
                        independent++;
                        continue;
                    }

                    dependent++;
                    Assert.Equal(0, Crafts.Practitioners(world, town, Craft.Weaver));

                    Crafts.Supply supply = Crafts.SupplyAt(world, town);
                    Assert.False(supply.Wool);
                    Assert.Equal(0.0, Crafts.Weight(Craft.Weaver, supply));

                    if (town.Specialization == SettlementSpecialization.Crafts)
                    {
                        Assert.Equal(1.0, Crafts.Shortfall(world, town));
                    }
                }
                finally
                {
                    foreach (TradeRoute route in cut) route.EndedYear = null;
                }

                Assert.True(Crafts.Supports(world, town, Craft.Weaver), "reopening the road did not restore the loom");
            }
        }

        _out.WriteLine($"weaving towns on a herding road: {dependent} stood on it, {independent} had wool of their own");
        Assert.True(dependent > 0, "no weaving town on the panel or the forty worlds after it depended on a herding neighbour's wool");
    }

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
        Shipwork: true);
}
