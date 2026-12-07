using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.World;
using Xunit;
using Xunit.Abstractions;

namespace HistoryEngine.Tests;

/// <summary>
/// The sailor (#260): a trade entered in a port with a sea passage somebody's hulls sail, a life
/// of dated voyages along real routes, and a way of dying that only the sea has.
/// </summary>
public sealed class SailorTests
{
    private static readonly ulong[] Panel = { 2, 7, 11, 42, 99 };

    private readonly ITestOutputHelper _out;

    public SailorTests(ITestOutputHelper output) => _out = output;

    /// <summary>The sea keeps its own ladder.</summary>
    [Fact]
    public void ASailorIsAShipsBoyAMarinerAndAMasterMariner()
    {
        Assert.Equal("ship's boy", Grades.Phrase(CraftGrade.Apprentice, Craft.Sailor));
        Assert.Equal("mariner", Grades.Phrase(CraftGrade.Journeyman, Craft.Sailor));
        Assert.Equal("master mariner", Grades.Phrase(CraftGrade.Master, Craft.Sailor));
        Assert.Equal("master mason", Grades.Phrase(CraftGrade.Master, Craft.Mason));
    }

    /// <summary>
    /// Every sailor was bound in a port with a sea passage open that year: nobody is put to the
    /// sea on a coast that had no ships to put him on.
    /// </summary>
    [Fact]
    public void ASailorIsBoundOnlyWhereThereIsAPassage()
    {
        int sailors = 0;

        foreach (ulong seed in Panel)
        {
            WorldState world = HistoryRun.Execute(TestWorlds.Standard(seed)).World;

            foreach (Figure figure in world.Figures)
            {
                if (figure.Craft != Craft.Sailor || figure.Grades.Count == 0) continue;

                CraftStep bound = figure.Grades[0];
                if (bound.SettlementId.IsNone) continue;
                sailors++;

                bool passage = world.TradeRoutes.Any(route =>
                    route.Mode == TradeRouteMode.Coastal
                    && route.Connects(bound.SettlementId)
                    && route.FoundedYear <= bound.Year
                    && (route.EndedYear is null || route.EndedYear >= bound.Year));

                Assert.True(
                    passage,
                    $"seed {seed}: {figure.Name} went to sea in {bound.Year} from a port with no open passage");
            }
        }

        _out.WriteLine($"sailors on the panel: {sailors}");
        Assert.True(sailors > 0);
    }

    /// <summary>
    /// Every voyage is dated, leaves the sailor's home port, and runs along a coastal route that
    /// joins its two ends and was open that year; and there are voyages.
    /// </summary>
    /// <remarks>
    /// "Absent where routes die" is the last clause: a route that closed carries no voyage after
    /// the year it closed, so a port whose passages are gone sends nobody to sea.
    /// </remarks>
    [Fact]
    public void EveryVoyageSailsARealPassageThatWasOpen()
    {
        int voyages = 0;

        foreach (ulong seed in Panel)
        {
            WorldState world = HistoryRun.Execute(TestWorlds.Standard(seed)).World;

            foreach (Figure figure in world.Figures)
            {
                foreach (Journey journey in figure.Journeys)
                {
                    if (journey.Kind != JourneyKind.Voyage) continue;
                    voyages++;

                    Assert.Equal(Craft.Sailor, figure.Craft);

                    TradeRoute route = world.TradeRoutes[journey.ViaId];
                    Assert.Equal(TradeRouteMode.Coastal, route.Mode);
                    Assert.True(route.Connects(journey.FromSettlementId));
                    Assert.Equal(journey.ToSettlementId, route.Other(journey.FromSettlementId));
                    Assert.True(
                        route.FoundedYear <= journey.Year && (route.EndedYear is null || route.EndedYear >= journey.Year),
                        $"seed {seed}: {figure.Name} sailed {route.Id} in {journey.Year}, "
                        + $"open {route.FoundedYear}–{route.EndedYear}");
                    Assert.True(journey.DurationDays >= 2);
                }
            }
        }

        _out.WriteLine($"voyages on the panel: {voyages}");
        Assert.True(voyages > 0, "nobody on the panel went to sea");
    }

    /// <summary>
    /// Everyone lost at sea died on the journey that was lost; a sailor's voyage is lost at a
    /// stated rate; and the deaths voyages add are a small share of the world's.
    /// </summary>
    /// <remarks>
    /// <para>The rate the decision log for #260 states is 1.6% of voyages, measured over a
    /// thousand years. At three hundred the panel sails about a hundred voyages and loses a
    /// handful, so the band is wide: it catches the hazard moving several-fold, not a draw.</para>
    ///
    /// <para>"Does not distort mortality" is asked of the voyages, which are the deaths this
    /// added. <see cref="DeathCause.LostAtSea"/> as a whole is larger, because it also names the
    /// merchants drowned on coastal legs who were filed as accidents before.</para>
    /// </remarks>
    [Fact]
    public void TheSeaTakesSailorsAtAStatedRateAndNotTheWorld()
    {
        int voyages = 0, voyagesLost = 0, deaths = 0, atSea = 0;

        foreach (ulong seed in Panel)
        {
            WorldState world = HistoryRun.Execute(TestWorlds.Standard(seed)).World;

            foreach (Figure figure in world.Figures)
            {
                if (figure.DeathYear is null) continue;
                deaths++;

                if (figure.DeathCause != DeathCause.LostAtSea) continue;
                atSea++;

                Journey last = Assert.Single(figure.Journeys, j => j.Outcome == JourneyOutcome.Lost);
                Assert.Equal(figure.DeathYear, last.Year);
            }

            foreach (Figure figure in world.Figures)
            {
                foreach (Journey journey in figure.Journeys)
                {
                    if (journey.Kind != JourneyKind.Voyage) continue;
                    voyages++;
                    if (journey.Outcome == JourneyOutcome.Lost) voyagesLost++;
                }
            }
        }

        double perVoyage = voyages == 0 ? 0.0 : (double)voyagesLost / voyages;
        double share = (double)voyagesLost / deaths;
        _out.WriteLine(
            $"voyages {voyages}, lost {voyagesLost} ({perVoyage:P2}, {share:P3} of all deaths); "
            + $"lost at sea on any journey {atSea} of {deaths} deaths");

        Assert.True(voyagesLost > 0, "no voyage on the panel was lost");
        Assert.InRange(perVoyage, 0.005, 0.08);
        Assert.True(share < 0.005, $"voyages took {share:P2} of all deaths");
    }
}
