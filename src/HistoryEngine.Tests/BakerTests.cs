using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.World;
using Xunit;
using Xunit.Abstractions;

namespace HistoryEngine.Tests;

/// <summary>
/// The baker (#270): a town's trade, on flour from the mill and fuel for the oven, named in the
/// record the way the rolls named it.
/// </summary>
public sealed class BakerTests
{
    private static readonly ulong[] Panel = { 2, 7, 11, 42, 99 };

    private readonly ITestOutputHelper _out;

    public BakerTests(ITestOutputHelper output) => _out = output;

    /// <summary>
    /// A town with grain and fuel keeps bakers; a village does not, nor a town with no fuel, nor
    /// one with no grain; and the baker stands on the miller.
    /// </summary>
    [Fact]
    public void ABakerWantsATownFlourAndFuel()
    {
        Assert.Contains(Craft.Miller, Crafts.Requires(Craft.Baker));

        Assert.True(Crafts.Weight(Craft.Baker, Open(SettlementTier.Town)) > 0.0);
        Assert.True(Crafts.Weight(Craft.Baker, Open(SettlementTier.Town) with { Fuel = Crafts.Fuel.Carried }) > 0.0);

        // A town on a slow river still bakes: its flour comes off a horse mill.
        Assert.True(Crafts.Weight(Craft.Baker, Open(SettlementTier.Town) with { WaterPower = false }) > 0.0);

        Assert.Equal(0.0, Crafts.Weight(Craft.Baker, Open(SettlementTier.Village)));
        Assert.Equal(0.0, Crafts.Weight(Craft.Baker, Open(SettlementTier.City) with { Fuel = Crafts.Fuel.None }));
        Assert.Equal(0.0, Crafts.Weight(Craft.Baker, Open(SettlementTier.City) with { Grain = false }));
    }

    /// <summary>The trade reads as a trade at every rung, and its company as the rolls wrote it.</summary>
    [Fact]
    public void TheBakerIsNamedAsTheRollsNamedHim()
    {
        Assert.Equal("baker", Crafts.Label(Craft.Baker));
        Assert.Equal("Bakers", Crafts.Company(Craft.Baker));
        Assert.Equal("the bakehouse", Crafts.Phrase(Craft.Baker));
        Assert.Equal("apprentice baker", Grades.Phrase(CraftGrade.Apprentice, Craft.Baker));
        Assert.Equal("master baker", Grades.Phrase(CraftGrade.Master, Craft.Baker));
        Assert.Equal("by the admission of the Bakers of Aldenmoor", Grades.AdmissionClaim(Craft.Baker, "Aldenmoor"));
    }

    /// <summary>
    /// Across the panel, every living town with grain and fuel can keep bakers and no village can;
    /// bakers are bound; and every line the record writes about one names the trade.
    /// </summary>
    /// <remarks>
    /// "Life stories and guild rolls" are read as the record writes them: the binding, each grade,
    /// and the title of any mastery of the company. The gate is asked of the finished world, as
    /// <c>CraftTests</c> explains — a road that brought the fuel can close after the binding.
    /// </remarks>
    [Fact]
    public void BakersKeepTheGrainTownsAndTheRecordNamesThem()
    {
        int grainTowns = 0, villages = 0, bakers = 0, guildsmen = 0, lines = 0, masteries = 0;

        foreach (ulong seed in Panel)
        {
            WorldState world = HistoryRun.Execute(TestWorlds.Standard(seed)).World;
            int seedTowns = 0, seedBakers = 0, seedGuildsmen = 0;
            long company = 0;

            foreach (Settlement settlement in world.Settlements)
            {
                if (!settlement.IsActive) continue;

                Crafts.Supply supply = Crafts.SupplyAt(world, settlement);
                bool supports = Crafts.Supports(world, settlement, Craft.Baker);

                if (settlement.Tier < SettlementTier.Town)
                {
                    Assert.False(supports, $"seed {seed}: the village of {settlement.Name} keeps a baker");
                    villages++;
                    continue;
                }

                if (!supply.Grain || supply.Fuel == Crafts.Fuel.None) continue;

                Assert.True(supports, $"seed {seed}: {settlement.Name} has grain and fuel and no baker");
                seedTowns++;
                company += Crafts.Practitioners(world, settlement, Craft.Baker);
            }

            foreach (Figure figure in world.Figures)
            {
                if (figure.Craft == Craft.None) continue;
                seedGuildsmen++;
                if (figure.Craft != Craft.Baker) continue;
                seedBakers++;

                foreach (OfficeHolding held in figure.Offices)
                {
                    if (held.Kind != OfficeKind.GuildMaster) continue;
                    Assert.EndsWith(" of the Bakers", held.Title, StringComparison.Ordinal);
                    masteries++;
                }
            }

            foreach (HistoryEvent entry in world.Chronicle.Events)
            {
                if (entry.Kind is not (EventKind.CraftTaken or EventKind.CraftAdvanced)) continue;
                if (!world.Figures.Contains(entry.Subject) || world.Figures[entry.Subject].Craft != Craft.Baker) continue;

                string prose = Narration.Render(entry, id => id.ToString());
                Assert.Matches(@" (apprentice |journeyman |master )?baker\b", prose);
                lines++;
            }

            _out.WriteLine(
                $"seed {seed,3}: grain towns with fuel {seedTowns,3}, company {company,5}, "
                + $"bakers recorded {seedBakers,3} of {seedGuildsmen} guildsmen ({(double)seedBakers / Math.Max(1, seedGuildsmen):P1})");

            grainTowns += seedTowns;
            bakers += seedBakers;
            guildsmen += seedGuildsmen;
        }

        _out.WriteLine(
            $"panel: {grainTowns} grain towns, {villages} villages, bakers {bakers} of {guildsmen} "
            + $"({(double)bakers / guildsmen:P1}), {lines} lines, {masteries} masteries");

        Assert.True(grainTowns > 0, "no living town on the panel had grain and fuel");
        Assert.True(villages > 0, "no living village on the panel to refuse a baker");
        Assert.True(bakers > 0, "the panel bound nobody to the bakehouse");
        Assert.True(lines > 0, "the record wrote nothing about any baker");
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
