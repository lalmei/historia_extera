using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.World;
using Xunit;
using Xunit.Abstractions;

namespace HistoryEngine.Tests;

/// <summary>
/// The goldsmith (#256), and the first learned craft (#251): gold is worked only where the wealth
/// supports a workshop and somebody brought the knowing, and the crown's regalia is always a
/// master's work.
/// </summary>
public sealed class GoldsmithTests
{
    private static readonly ulong[] Panel = { 2, 7, 11, 42, 99 };

    private readonly ITestOutputHelper _out;

    public GoldsmithTests(ITestOutputHelper output) => _out = output;

    /// <summary>A wealthy town that has never worked gold can keep no goldsmith until it learns how.</summary>
    [Fact]
    public void AGoldsmithNeedsTheKnowingAsWellAsTheWealth()
    {
        (WorldState world, Settlement town) = AWealthyTown();
        town.Practices.Clear();

        Assert.True(Crafts.GroundAllows(world, town, Craft.Goldsmith));
        Assert.False(Crafts.Supports(world, town, Craft.Goldsmith));
        Assert.Equal(0, Crafts.Practitioners(world, town, Craft.Goldsmith));

        Learn(town);

        Assert.True(Crafts.Supports(world, town, Craft.Goldsmith));
        Assert.True(Crafts.Practitioners(world, town, Craft.Goldsmith) > 0);
    }

    /// <summary>
    /// Below the wealth floor no goldsmith is kept or raised, whatever the town knows (#256).
    /// </summary>
    /// <remarks>
    /// The floor is <c>Supply.Wealth</c> at town tier or above: a capital, a city, or a town on at
    /// least two trade routes. A village that is none of those holds the craft in name only.
    /// </remarks>
    [Fact]
    public void NoGoldsmithIsKeptOrRaisedBelowTheWealthFloor()
    {
        (WorldState world, Settlement town) = AWealthyTown();
        Learn(town);

        town.IsCapital = false;
        town.Tier = SettlementTier.Village;

        Assert.True(town.Holds(Craft.Goldsmith));
        Assert.False(Crafts.GroundAllows(world, town, Craft.Goldsmith));
        Assert.False(Crafts.Supports(world, town, Craft.Goldsmith));
        Assert.Equal(0, Crafts.Practitioners(world, town, Craft.Goldsmith));
        Assert.Null(Levies.Raise(world, town, Craft.Goldsmith, world.Config.StartYear));
    }

    [Fact]
    public void AHeavySackEndsTheCraftAndALightOneDoesNot()
    {
        (WorldState world, Settlement town) = AWealthyTown();
        town.Practices.Clear();
        Learn(town);

        Practices.Sacked(world, town, 0.25, 40);
        Assert.True(town.Holds(Craft.Goldsmith));

        Practices.Sacked(world, town, 0.40, 41);
        Assert.False(town.Holds(Craft.Goldsmith));

        // Lost, not erased: the holding stays, with its loss, so the town is never read as one that
        // had nothing to lose.
        PracticeHolding holding = Assert.Single(town.Practices);
        Assert.Equal(41, holding.LostYear);
        Assert.Equal(PracticeLoss.Sacked, holding.Loss);
        Assert.Contains(
            world.Chronicle.Events,
            e => e.Kind == EventKind.PracticeLost && e.Subject == town.Id && e.Year == 41);
    }

    /// <summary>
    /// Across the panel, every goldsmith took the trade where it was held, every arrival names how
    /// it came, every loss says why, and every crown's regalia was made by a master goldsmith.
    /// </summary>
    [Fact]
    public void GoldIsWorkedOnlyWhereTheCraftHasReachedAndRegaliaIsAMastersWork()
    {
        int goldsmiths = 0, arrivals = 0, carried = 0, followed = 0, losses = 0, jewels = 0, regalia = 0;

        foreach (ulong seed in Panel)
        {
            WorldState world = HistoryRun.Execute(TestWorlds.Standard(seed)).World;

            foreach (HistoryEvent entry in world.Chronicle.Events)
            {
                if (entry.Kind != EventKind.CraftTaken) continue;

                Figure figure = world.Figures[entry.Subject];
                if (figure.Craft != Craft.Goldsmith) continue;

                // Where the trade was taken, as the event records it — a goldsmith sent out to carry
                // the craft takes it at home and only then moves.
                Settlement town = world.Settlements[entry.Location];
                Assert.True(
                    HeldIn(town, Craft.Goldsmith, entry.Year),
                    $"seed {seed}: {figure.Name} took the goldsmith's trade in {entry.Year} at "
                    + $"{town.Name}, which did not hold it");
                goldsmiths++;
            }

            foreach (Settlement town in world.Settlements)
            {
                foreach (PracticeHolding holding in town.Practices)
                {
                    arrivals++;
                    Assert.Contains(
                        world.Chronicle.Events,
                        e => e.Kind == EventKind.PracticeArrived && e.Subject == town.Id && e.Year == holding.Since);

                    switch (holding.Origin)
                    {
                        case PracticeOrigin.Carried:
                            // A carried craft names a carrier who knew it and lived there that year.
                            Figure carrier = world.Figures[holding.CarrierId];
                            Assert.Equal(holding.Craft, carrier.Craft);
                            Assert.Equal(town.Id, ResidenceIn(carrier, holding.Since));
                            carried++;
                            break;

                        case PracticeOrigin.Followed:
                            // A craft that followed a route names no carrier, and came from a town
                            // that already held it.
                            Assert.True(holding.CarrierId.IsNone);
                            Settlement from = world.Settlements[holding.FromSettlementId];
                            Assert.True(
                                HeldIn(from, holding.Craft, holding.Since - 1),
                                $"seed {seed}: the craft reached {town.Name} in {holding.Since} "
                                + $"from {from.Name}, which did not hold it");
                            followed++;
                            break;

                        default:
                            Assert.True(holding.CarrierId.IsNone);
                            break;
                    }

                    if (holding.IsHeld) continue;

                    Assert.NotEqual(PracticeLoss.None, holding.Loss);
                    Assert.True(holding.LostYear >= holding.Since);
                    losses++;
                }
            }

            foreach (Artifact artifact in world.Artifacts)
            {
                if (artifact.Kind is not (ArtifactKind.Jewel or ArtifactKind.Regalia)) continue;

                Assert.False(
                    artifact.CreatorId.IsNone,
                    $"seed {seed}: {artifact.Name} ({artifact.Kind}) names no maker");

                Figure maker = world.Figures[artifact.CreatorId];
                Assert.Equal(Craft.Goldsmith, maker.Craft);

                if (artifact.Kind == ArtifactKind.Jewel)
                {
                    jewels++;
                    continue;
                }

                // Patron and maker apart: the crown paid, a master made it.
                Assert.Equal(Grades.Top, maker.Grade);
                Assert.False(artifact.PatronId.IsNone, $"seed {seed}: {artifact.Name} names no patron");
                Assert.NotEqual(artifact.PatronId, artifact.CreatorId);
                regalia++;
            }
        }

        _out.WriteLine(
            $"goldsmiths {goldsmiths}, holdings {arrivals} ({carried} carried, {followed} followed a route), "
            + $"lost {losses}, "
            + $"jewels {jewels}, regalia {regalia}");

        Assert.True(followed > 0, "the craft never travelled across the panel");
        Assert.True(regalia > 0, "no crown on the panel had regalia made");
    }

    private static (WorldState World, Settlement Town) AWealthyTown()
    {
        WorldState world = WorldBuilder.Create(TestWorlds.Small());
        Settlement town = world.Settlements[0];

        // A city is wealthy whatever its routes, which keeps the test about the knowing.
        town.Tier = SettlementTier.City;
        return (world, town);
    }

    private static void Learn(Settlement town) =>
        town.Practices.Add(new PracticeHolding(
            Craft.Goldsmith, 1, PracticeOrigin.Founding, EntityId.None, EntityId.None));

    private static bool HeldIn(Settlement town, Craft craft, int year)
    {
        foreach (PracticeHolding holding in town.Practices)
        {
            if (holding.Craft != craft || holding.Since > year) continue;
            if (holding.LostYear is null || holding.LostYear >= year) return true;
        }

        return false;
    }

    private static EntityId ResidenceIn(Figure figure, int year)
    {
        EntityId found = figure.Residences.Count > 0 ? figure.Residences[0].SettlementId : figure.ResidenceSettlementId;

        foreach (Residence residence in figure.Residences)
        {
            if (residence.FromYear <= year) found = residence.SettlementId;
        }

        return found;
    }
}
