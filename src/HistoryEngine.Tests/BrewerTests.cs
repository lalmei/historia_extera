using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.World;
using Xunit;
using Xunit.Abstractions;

namespace HistoryEngine.Tests;

/// <summary>
/// The brewer (#271): grain, water, fuel and casks, all four or none — the craft whose gate is a
/// conjunction, and so the proof that requirements compose (#253).
/// </summary>
public sealed class BrewerTests
{
    private static readonly ulong[] Panel = { 2, 7, 11, 42, 99 };

    private readonly ITestOutputHelper _out;

    public BrewerTests(ITestOutputHelper output) => _out = output;

    /// <summary>
    /// Take away any one of the four from a town that has all of them and the brewhouse goes,
    /// while the other three stay — so it is that input, and nothing it dragged with it, that
    /// closed it.
    /// </summary>
    [Fact]
    public void RemovingAnyOneOfTheFourRemovesTheBrewer()
    {
        Crafts.Supply all = Open(SettlementTier.Town);
        Assert.True(Crafts.Weight(Craft.Brewer, all) > 0.0, "a town with all four keeps no brewer");
        Assert.Contains(Craft.Cooper, Crafts.Requires(Craft.Brewer));
        Assert.Contains(Craft.Miller, Crafts.Requires(Craft.Brewer));

        var removals = new (string Input, Crafts.Supply Supply)[]
        {
            ("grain", all with { Grain = false }),
            ("water", all with { WaterPower = false }),
            ("fuel", all with { Fuel = Crafts.Fuel.None }),

            // The cooper works the town's own timber; without it there are no casks, though the
            // town still has fuel carted in for the copper.
            ("cooperage", all with { Timber = false, Fuel = Crafts.Fuel.Carried }),
        };

        foreach ((string input, Crafts.Supply without) in removals)
        {
            Assert.True(
                Crafts.Weight(Craft.Brewer, without) == 0.0,
                $"a town without {input} still keeps a brewer");

            bool grain = without.Grain;
            bool water = without.WaterPower;
            bool fuel = without.Fuel != Crafts.Fuel.None;
            bool casks = Crafts.Weight(Craft.Cooper, without) > 0.0;
            int present = (grain ? 1 : 0) + (water ? 1 : 0) + (fuel ? 1 : 0) + (casks ? 1 : 0);

            // Fuel is wood here: a town no timber reaches has neither a fire under the copper nor
            // a carpenter to cut a cooper's staves (#258), so the casks go with the fuel. Every
            // other input stands alone.
            int expected = input == "fuel" ? 2 : 3;
            Assert.True(present == expected, $"taking {input} away took {4 - present} of the four with it");
            if (input == "fuel") Assert.False(casks, "a town with no wood in reach still made casks");
        }
    }

    /// <summary>The trade reads as a trade at every rung, and its company as the rolls wrote it.</summary>
    [Fact]
    public void TheBrewerIsNamedAsTheRollsNamedHim()
    {
        Assert.Equal("brewer", Crafts.Label(Craft.Brewer));
        Assert.Equal("Brewers", Crafts.Company(Craft.Brewer));
        Assert.Equal("the brewhouse", Crafts.Phrase(Craft.Brewer));
        Assert.Equal("journeyman brewer", Grades.Phrase(CraftGrade.Journeyman, Craft.Brewer));
        Assert.Equal("master brewer", Grades.Phrase(CraftGrade.Master, Craft.Brewer));
        Assert.Equal("by the admission of the Brewers of Aldenmoor", Grades.AdmissionClaim(Craft.Brewer, "Aldenmoor"));
    }

    /// <summary>
    /// Across the panel, a town keeps brewers exactly when it meets all four conditions; some
    /// towns do and some do not; brewers are bound; and every line about one names the trade.
    /// </summary>
    /// <remarks>
    /// Also writes out the share of brewers who are women against the share of all guildsmen who
    /// are, which the issue asks to have stated: the draw is even for every trade, see the brewer's
    /// arm of <c>Crafts.Own</c>.
    /// </remarks>
    [Fact]
    public void BrewersKeepTheTownsThatHaveAllFour()
    {
        int towns = 0, allFour = 0, brewers = 0, women = 0, guildsmen = 0, guildswomen = 0, lines = 0;

        foreach (ulong seed in Panel)
        {
            WorldState world = HistoryRun.Execute(TestWorlds.Standard(seed)).World;
            int seedTowns = 0, seedFour = 0, seedGrain = 0, seedWater = 0, seedFuel = 0, seedCasks = 0;
            int seedBrewers = 0, seedWomen = 0, seedGuildsmen = 0;

            foreach (Settlement settlement in world.Settlements)
            {
                if (!settlement.IsActive || settlement.Tier < SettlementTier.Town) continue;
                seedTowns++;

                Crafts.Supply supply = Crafts.SupplyAt(world, settlement);
                bool grain = supply.Grain;
                bool water = supply.WaterPower;
                bool fuel = supply.Fuel != Crafts.Fuel.None;
                bool casks = Crafts.Weight(Craft.Cooper, supply) > 0.0;

                if (grain) seedGrain++;
                if (water) seedWater++;
                if (fuel) seedFuel++;
                if (casks) seedCasks++;

                bool four = grain && water && fuel && casks;
                if (four) seedFour++;

                Assert.Equal(four, Crafts.Supports(world, settlement, Craft.Brewer));
            }

            foreach (Figure figure in world.Figures)
            {
                if (figure.Craft == Craft.None) continue;
                seedGuildsmen++;
                if (figure.Sex == Sex.Female) guildswomen++;
                if (figure.Craft != Craft.Brewer) continue;
                seedBrewers++;
                if (figure.Sex == Sex.Female) seedWomen++;

                foreach (OfficeHolding held in figure.Offices)
                {
                    if (held.Kind != OfficeKind.GuildMaster) continue;
                    Assert.EndsWith(" of the Brewers", held.Title, StringComparison.Ordinal);
                }
            }

            foreach (HistoryEvent entry in world.Chronicle.Events)
            {
                if (entry.Kind is not (EventKind.CraftTaken or EventKind.CraftAdvanced)) continue;
                if (!world.Figures.Contains(entry.Subject) || world.Figures[entry.Subject].Craft != Craft.Brewer) continue;

                Assert.Matches(@" (apprentice |journeyman |master )?brewer\b", Narration.Render(entry, id => id.ToString()));
                lines++;
            }

            _out.WriteLine(
                $"seed {seed,3}: towns {seedTowns,3}; grain {seedGrain,3}, water {seedWater,3}, fuel {seedFuel,3}, "
                + $"casks {seedCasks,3}; all four {seedFour,3} ({(double)seedFour / Math.Max(1, seedTowns):P0}); "
                + $"brewers {seedBrewers,2} of {seedGuildsmen} ({(double)seedBrewers / Math.Max(1, seedGuildsmen):P1}), {seedWomen} women");

            towns += seedTowns;
            allFour += seedFour;
            brewers += seedBrewers;
            women += seedWomen;
            guildsmen += seedGuildsmen;
        }

        _out.WriteLine(
            $"panel: all four in {allFour} of {towns} towns ({(double)allFour / towns:P1}); brewers {brewers} of "
            + $"{guildsmen} ({(double)brewers / guildsmen:P1}); women {women} of {brewers} brewers, "
            + $"{guildswomen} of {guildsmen} guildsmen ({(double)guildswomen / guildsmen:P1}); {lines} lines");

        Assert.True(allFour > 0, "no town on the panel met all four conditions");
        Assert.True(allFour < towns, "every town on the panel met all four conditions, so the gate never bit");
        Assert.True(brewers > 0, "the panel bound nobody to the brewhouse");
        Assert.True(lines > 0, "the record wrote nothing about any brewer");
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
