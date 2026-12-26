using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.World;
using Xunit;

namespace HistoryEngine.Tests;

/// <summary>A manual teaches what the record of its author shows, and nothing else follows from it (#240).</summary>
public sealed class ManualsTests
{
    private static readonly ulong[] Panel = { 2, 7, 11, 42, 99 };

    private static readonly Lazy<WorldState[]> Worlds = new(
        () => Panel.Select(seed => HistoryRun.Execute(TestWorlds.Standard(seed)).World).ToArray());

    private static IEnumerable<(WorldState World, Artifact Book, TomeContents Contents)> Books() =>
        Worlds.Value.SelectMany(world => world.Artifacts
            .Where(book => book.TomeContents is not null)
            .Select(book => (world, book, book.TomeContents!)));

    [Fact]
    public void AManualRestsOnTheRecordOfWhoeverItIsNamedFor()
    {
        foreach ((WorldState world, Artifact book, TomeContents contents) in Books())
        {
            Assert.Equal(Manuals.IsManual(contents.Kind), contents.Teaches is not null);
            if (contents.Teaches is not { } teaches) continue;

            Figure knows = world.Figures[contents.SubjectId];
            Assert.NotEmpty(teaches.Grounds);
            Assert.Equal(contents.Kind == TomeContentKind.CraftManual, teaches.Craft is not null);
            Assert.Equal(Manuals.Title(contents.Kind) + " of " + knows.Name, book.Name);

            switch (contents.Kind)
            {
                case TomeContentKind.SiegeManual:
                    Assert.Equal(knows.Id, book.CreatorId);
                    Assert.True(knows.Rank >= MilitaryRank.Captain);
                    Assert.All(teaches.Grounds, id =>
                    {
                        Assert.True(world.Battles[id].IsSiege);
                        Assert.True(world.Battles[id].Year <= book.CreatedYear);
                        Assert.Contains(knows.Campaigns, memory => memory.BattleId == id);
                    });
                    break;

                case TomeContentKind.CraftManual:
                    Assert.Equal(knows.Id, book.CreatorId);
                    Assert.Equal(knows.Craft, teaches.Craft);
                    Assert.Contains(knows.Grades, step =>
                        step.Grade >= Grades.Top && book.CreatedYear - step.Year >= 10);
                    Assert.All(
                        teaches.Grounds.Where(id => id.Kind == EntityKind.Artifact),
                        id => Assert.Equal(knows.Id, world.Artifacts[id].CreatorId));
                    break;

                default:
                    Assert.All(teaches.Grounds, id => Assert.Contains(knows.Undertakings, goal =>
                        goal.Kind == UndertakingKind.TradeVenture
                        && goal.State == UndertakingState.Succeeded
                        && goal.TargetId == id
                        && goal.EndYear <= book.CreatedYear));
                    break;
            }
        }
    }

    [Fact]
    public void AManualMakesNoClaimAboutTheSky()
    {
        Assert.All(
            Books().Where(entry => entry.Contents.Teaches is not null),
            entry => Assert.Empty(entry.Contents.Carries));
    }

    [Fact]
    public void NobodyTriesTwice()
    {
        foreach (WorldState world in Worlds.Value)
        {
            Assert.All(world.Figures, figure => Assert.True(
                figure.Undertakings.Count(work => Manuals.KindOf(work) is not null) <= 1));
        }
    }

    [Fact]
    public void ManualsAreRareAndAllThreeKindsAreWritten()
    {
        List<TomeContents> all = Books().Select(entry => entry.Contents).ToList();
        Assert.InRange(all.Count(contents => contents.Teaches is not null), 5, 30);
        Assert.All(
            new[] { TomeContentKind.SiegeManual, TomeContentKind.CraftManual, TomeContentKind.RouteBook },
            kind => Assert.Contains(all, contents => contents.Kind == kind));
        Assert.True(all.Count <= 196, $"{all.Count} books over the panel");
    }
}
