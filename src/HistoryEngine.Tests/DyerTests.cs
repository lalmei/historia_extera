using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Serialization;
using HistoryEngine.World;
using Xunit;
using Xunit.Abstractions;

namespace HistoryEngine.Tests;

/// <summary>
/// The dyer (#262), the fourth learned craft: it needs the town's looms, running water and a road
/// to the dyestuff as well as the knowing, a garment says on itself whether it was dyed, and a
/// town whose road to the dyestuff closes makes undyed cloth from that year.
/// </summary>
public sealed class DyerTests
{
    private static readonly ulong[] Panel = { 2, 7, 11, 42, 99 };

    private readonly ITestOutputHelper _out;

    public DyerTests(ITestOutputHelper output) => _out = output;

    /// <summary>
    /// With every other input at hand, the dyer falls without a weaving trade, without running
    /// water, without the dyestuff, without the knowing, or below a town.
    /// </summary>
    [Fact]
    public void EveryGateIsAsked()
    {
        Crafts.Supply open = Open();

        Assert.True(Crafts.Weight(Craft.Dyer, open) > 0.0);

        // The weaving trade, asked through the requirement table (#253) rather than repeated.
        Assert.Contains(Craft.Weaver, Crafts.Requires(Craft.Dyer));
        Assert.Equal(0.0, Crafts.Weight(Craft.Weaver, open with { Wool = false }));
        Assert.Equal(0.0, Crafts.Weight(Craft.Dyer, open with { Wool = false }));

        Assert.Equal(0.0, Crafts.Weight(Craft.Dyer, open with { WaterPower = false }));
        Assert.Equal(0.0, Crafts.Weight(Craft.Dyer, open with { DyeReaches = false }));
        Assert.Equal(0.0, Crafts.Weight(Craft.Dyer, open with { Dyework = false }));
        Assert.Equal(0.0, Crafts.Weight(Craft.Dyer, open with { Tier = SettlementTier.Village }));

        // A learned craft (#251): the ground may allow it where nobody knows it.
        Assert.True(Crafts.IsLearned(Craft.Dyer));
    }

    /// <summary>
    /// Across the panel, every town with the looms, the water and the road but not the knowing
    /// keeps no dyer, and there are such towns as well as towns that do dye.
    /// </summary>
    [Fact]
    public void NoTownDyesOnItsGroundAlone()
    {
        int unlearned = 0, learned = 0;

        foreach (ulong seed in Panel)
        {
            WorldState world = HistoryRun.Execute(TestWorlds.Standard(seed)).World;

            foreach (Settlement town in world.Settlements)
            {
                if (!town.IsActive || !Crafts.GroundAllows(world, town, Craft.Dyer)) continue;

                if (town.Holds(Craft.Dyer))
                {
                    Assert.True(Crafts.Supports(world, town, Craft.Dyer));
                    learned++;
                    continue;
                }

                Assert.False(
                    Crafts.Supports(world, town, Craft.Dyer),
                    $"seed {seed}: {town.Name} keeps dyers without knowing the craft");
                Assert.Equal(0, Crafts.Practitioners(world, town, Craft.Dyer));
                unlearned++;
            }
        }

        _out.WriteLine($"towns with the ground for dyeing: {unlearned} without the craft, {learned} with it");

        Assert.True(unlearned > 0, "no town on the panel had the ground for dyeing and lacked the craft");
        Assert.True(learned > 0, "no town on the panel dyed");
    }

    /// <summary>
    /// A garment made in a town that keeps dyers is dyed and says so on itself and in the export;
    /// one made in a weaving town that keeps none is not; and every dyed garment the panel's own
    /// history made came out of a town that held the craft that year.
    /// </summary>
    /// <remarks>
    /// The panel's own garments are too few at three hundred years to carry both halves of the
    /// test (the decision log for #262 has the thousand-year counts), so each weaving town on the
    /// panel is also asked to make one garment now, through the same <see cref="Treasures.Create"/>
    /// the yearly pass uses.
    /// </remarks>
    [Fact]
    public void DyedClothIsDistinguishableInTheRecord()
    {
        int dyed = 0, plain = 0, historic = 0, exported = 0;

        foreach (ulong seed in Panel)
        {
            HistoryRun run = HistoryRun.Execute(TestWorlds.Standard(seed));
            WorldState world = run.World;

            foreach (Artifact artifact in world.Artifacts)
            {
                if (!artifact.Dyed) continue;
                historic++;

                Assert.Equal(ArtifactKind.Clothing, artifact.Kind);
                Settlement origin = world.Settlements[artifact.OriginSettlementId];
                Assert.Contains(origin.Practices, holding =>
                    holding.Craft == Craft.Dyer
                    && holding.Since <= artifact.CreatedYear
                    && (holding.LostYear is not int lost || lost > artifact.CreatedYear));
            }

            var made = new List<(EntityId Id, bool Dyes)>();
            foreach (Settlement town in world.Settlements.ToList())
            {
                if (!town.IsActive || town.Tier < SettlementTier.Town) continue;
                if (!Crafts.Supports(world, town, Craft.Weaver)) continue;

                bool dyes = Crafts.Supports(world, town, Craft.Dyer);
                Artifact garment = Treasures.Create(
                    world, town, ArtifactKind.Clothing, EntityId.None, EntityId.None, world.Year);

                Assert.Equal(dyes, garment.Dyed);
                made.Add((garment.Id, dyes));
                if (dyes) dyed++;
                else plain++;
            }

            // And the export carries it: present and true for a dyed garment, absent for the rest.
            // Asked of a world that has both, since building an export is the slow part.
            if (!made.Any(garment => garment.Dyes) || made.All(garment => garment.Dyes)) continue;

            exported++;
            WorldExport export = run.ToExport();
            foreach ((EntityId id, bool dyes) in made)
            {
                ExportArtifact written = export.Artifacts.Single(artifact => artifact.Id == id);
                Assert.Equal(dyes ? true : null, written.Dyed);
            }
        }

        _out.WriteLine($"garments made in weaving towns: {dyed} dyed, {plain} not; dyed garments in the panel's own history: {historic}");

        Assert.True(dyed > 0, "no weaving town on the panel dyed");
        Assert.True(plain > 0, "every weaving town on the panel dyed");
        Assert.True(exported > 0, "no world on the panel had both dyed and undyed garments to export");
    }

    /// <summary>
    /// A dyeing town whose dyestuff reached it only from growing country makes undyed cloth, and
    /// keeps and raises no dyer, from the year the roads to that country close.
    /// </summary>
    /// <remarks>
    /// <para>The stated number of years is none, as for the weaver's wool (#261): the gate is read
    /// wherever it is asked, and a garment is dyed or not by the town's supply in the year it is
    /// made. The craft itself is not lost — nothing about a closed road makes a dyer forget his
    /// recipes, and reopening the road restores the vats at once. The dyers already in the record
    /// keep their trade for life, as every craftsman does.</para>
    ///
    /// <para>Only the roads to farming country are closed, so whatever else the town lost is
    /// counted apart: a town that lost its wool or its wealth with the same roads is not evidence
    /// about the dyestuff.</para>
    /// </remarks>
    [Fact]
    public void LosingTheRoadToTheDyestuffEndsDyedCloth()
    {
        int dependent = 0, other = 0;

        foreach (ulong seed in Panel)
        {
            WorldState world = HistoryRun.Execute(TestWorlds.Standard(seed)).World;
            int year = world.Year;

            foreach (Settlement town in world.Settlements.ToList())
            {
                if (!town.IsActive || !Crafts.Supports(world, town, Craft.Dyer)) continue;

                Assert.True(Treasures.Create(
                    world, town, ArtifactKind.Clothing, EntityId.None, EntityId.None, year).Dyed);

                var cut = new List<TradeRoute>();
                foreach (TradeRoute route in TradeRoutes.From(world, town.Id))
                {
                    if (Crafts.IsFarmGround(world, world.Settlements[route.Other(town.Id)])) cut.Add(route);
                }

                Assert.NotEmpty(cut);
                foreach (TradeRoute route in cut) route.EndedYear = year;

                try
                {
                    Crafts.Supply supply = Crafts.SupplyAt(world, town);
                    Assert.False(supply.DyeReaches);
                    Assert.False(Crafts.Supports(world, town, Craft.Dyer));
                    Assert.Equal(0, Crafts.Practitioners(world, town, Craft.Dyer));
                    Assert.False(Treasures.Create(
                        world, town, ArtifactKind.Clothing, EntityId.None, EntityId.None, year).Dyed);

                    // The knowing is still there; the road was what it stood on.
                    Assert.True(town.Holds(Craft.Dyer));

                    if (Crafts.Weight(Craft.Dyer, supply with { DyeReaches = true }) > 0.0) dependent++;
                    else other++;
                }
                finally
                {
                    foreach (TradeRoute route in cut) route.EndedYear = null;
                }

                Assert.True(Crafts.Supports(world, town, Craft.Dyer), "reopening the road did not restore the vats");
            }
        }

        _out.WriteLine($"dyeing towns cut off from growing country: {dependent} lost only the dyestuff, {other} lost more with it");
        Assert.True(dependent > 0, "no dyeing town on the panel lost only its dyestuff");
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
        Shipwork: true,
        Dyework: true,
        DyeReaches: true);
}
