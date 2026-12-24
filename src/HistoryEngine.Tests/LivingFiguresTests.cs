using HistoryEngine.Entities;
using HistoryEngine.Serialization;
using HistoryEngine.Systems;
using HistoryEngine.World;
using Xunit;

namespace HistoryEngine.Tests;

/// <summary>
/// The walk over the living has to be the walk over everybody with the dead left out.
/// </summary>
/// <remarks>
/// The golden export says no history moved. These say why it cannot: which people a walk reaches
/// and when it decides, and that nothing a system would still act on is ever left with the dead.
/// </remarks>
public sealed class LivingFiguresTests
{
    [Theory]
    [InlineData(42UL)]
    [InlineData(7UL)]
    public void ItIsTheTableWithoutTheDeadEveryYear(ulong seed)
    {
        WorldConfig config = TestWorlds.Standard(seed) with { Years = 250 };

        HistoryRun.Execute(config, null, world =>
        {
            Assert.Equal(world.Figures.Where(figure => figure.IsAlive), Walk(world));

            int since = world.Year - Offices.GraceYears;
            Assert.Equal(
                world.Figures.Where(figure => figure.IsAlive || figure.DeathYear >= since),
                WalkSince(world, since));

            return true;
        });
    }

    /// <summary>
    /// The passes over quarrels, plots, friendships, undertakings and offices look only at the
    /// living, so one left open by somebody dead would never be closed.
    /// </summary>
    [Theory]
    [InlineData(42UL)]
    [InlineData(11UL)]
    public void TheDeadLeaveNothingOpen(ulong seed)
    {
        WorldConfig config = TestWorlds.Standard(seed) with { Years = 250 };

        HistoryRun.Execute(config, null, world =>
        {
            foreach (Figure figure in world.Figures)
            {
                if (figure.IsAlive) continue;

                Assert.DoesNotContain(figure.Undertakings, item => item.State == UndertakingState.Active);
                Assert.DoesNotContain(figure.Disputes, item => item.IsOpen);
                Assert.DoesNotContain(figure.Affinities, item => item.IsOpen);
                Assert.DoesNotContain(figure.Plots, item => item.IsOpen && item.LeaderId == figure.Id);
                Assert.DoesNotContain(figure.Guardianships, item => item.IsActive);
                Assert.Null(figure.CurrentOffice);
                Assert.DoesNotContain(figure.Offices, held => held.ToYear > figure.DeathYear);
            }

            return true;
        });
    }

    [Fact]
    public void ADeathDuringAWalkIsSeenByTheRestOfIt()
    {
        WorldState world = WorldBuilder.Create(TestWorlds.Small());
        List<Figure> before = Walk(world);
        Assert.True(before.Count >= 2);

        var reached = new List<Figure>();
        foreach (Figure figure in world.LivingFigures)
        {
            reached.Add(figure);
            before[^1].DeathYear = world.Year;

            // A walk inside a walk sees the same people and does not disturb the outer one.
            Assert.Equal(before.SkipLast(1), Walk(world));
        }

        Assert.Equal(before.SkipLast(1), reached);
    }

    [Fact]
    public void ABirthDuringAWalkWaitsForTheNext()
    {
        WorldState world = WorldBuilder.Create(TestWorlds.Small());
        Civilization realm = world.Civilizations[0];
        List<Figure> before = Walk(world);

        var reached = new List<Figure>();
        foreach (Figure figure in world.LivingFigures)
        {
            reached.Add(figure);
            Houses.NewFigure(world, realm, world.CultureOf(realm), Sex.Female, world.Year);
            Walk(world);
        }

        Assert.Equal(before, reached);
        Assert.Equal(before.Count * 2, Walk(world).Count);
    }

    [Fact]
    public void AskingAboutTheLongDeadIsRefusedRatherThanAnsweredShort()
    {
        WorldState world = WorldBuilder.Create(TestWorlds.Small());
        new Simulator().Run(world);

        Assert.Throws<ArgumentOutOfRangeException>(
            () => world.LivingFigures.AndDeadSince(world.StartYear));
    }

    private static List<Figure> Walk(WorldState world)
    {
        var found = new List<Figure>();
        foreach (Figure figure in world.LivingFigures) found.Add(figure);
        return found;
    }

    private static List<Figure> WalkSince(WorldState world, int year)
    {
        var found = new List<Figure>();
        foreach (Figure figure in world.LivingFigures.AndDeadSince(year)) found.Add(figure);
        return found;
    }
}
