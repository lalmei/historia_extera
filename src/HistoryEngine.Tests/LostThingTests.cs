using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.World;
using Xunit;
using Xunit.Abstractions;

namespace HistoryEngine.Tests;

/// <summary>
/// What a lost thing must be true of: it burned, or it lies somewhere, or it was carried off, and
/// only the second can come back (#229).
/// </summary>
public sealed class LostThingTests
{
    private readonly ITestOutputHelper _out;

    public LostThingTests(ITestOutputHelper output) => _out = output;

    /// <summary>A young world with a town to lose things in, another to carry them to, and a finder.</summary>
    private static (WorldState World, Settlement Old, Settlement Home, Figure Finder) Fixture()
    {
        WorldState world = HistoryRun.Execute(TestWorlds.Small() with { Years = 0 }).World;
        Figure finder = world.Figures.First(figure => figure.IsAlive && !world.ResidenceOf(figure).IsNone);
        Settlement home = world.Settlements[world.ResidenceOf(finder)];
        Settlement old = world.Settlements.First(town => town.CivilizationId != home.CivilizationId);
        return (world, old, home, finder);
    }

    private static Artifact Book(WorldState world, Settlement town, Figure author)
    {
        var work = new Artifact(world.Artifacts.NextId, "Register of Dunmere", ArtifactKind.Tome, town.Id, 1)
        {
            TomeContents = new TomeContents(
                TomeContentKind.Cosmology, author.Id, EntityId.None, Array.Empty<TomeSection>(), 1)
            {
                CopyLimit = 1,
            },
        };
        world.Artifacts.Add(work);
        return work;
    }

    [Fact]
    public void ARecoveredObjectIsTheSameOneWithAGapInItsRecord()
    {
        (WorldState world, Settlement old, Settlement home, Figure finder) = Fixture();
        Artifact crown = Treasures.Create(
            world, old, ArtifactKind.Regalia, EntityId.None, EntityId.None, 1);
        Treasures.LoseAll(world, old, 5, "abandoned with the town", LossFate.LeftBehind);

        LostThing thing = LostThings.Sought(crown)!;
        Assert.Equal(old.Id, thing.LiesAt);
        LostThings.BringHome(world, thing, finder, 40);

        Assert.True(crown.IsExtant);
        Assert.Null(crown.Fate);
        Assert.Equal(home.Id, crown.HolderId);
        Assert.Equal(finder.Id, crown.OwnerId);
        Assert.Null(LostThings.Sought(crown));
        Assert.Equal(new[] { 1, 5, 40 }, crown.Provenance.Select(entry => entry.Year));
        Assert.Equal(LossFate.LeftBehind, crown.Provenance[1].Fate);
        Assert.True(crown.Provenance[1].SettlementId.IsNone);
        Assert.Null(crown.Provenance[2].Fate);

        HistoryEvent told = world.Chronicle.Events.Single(entry => entry.Kind == EventKind.ArtifactRecovered);
        Assert.Contains(home.Name, world.Narrate(told));
        Assert.StartsWith("Recovered", Narration.Render(told, world.NameOf, finder.Id));
    }

    [Theory]
    [InlineData(LossFate.Destroyed)]
    [InlineData(LossFate.Taken)]
    public void WhatBurnedOrWasCarriedOffIsNeverSought(LossFate fate)
    {
        (WorldState world, Settlement old, Settlement home, _) = Fixture();
        Artifact crown = Treasures.Create(
            world, old, ArtifactKind.Regalia, EntityId.None, EntityId.None, 1);
        Treasures.LoseAll(world, old, 5, "a loss", fate);

        Assert.Null(LostThings.Sought(crown));
        Assert.Throws<InvalidOperationException>(() => crown.Recover(home.Id, EntityId.None, 6, "found"));
        Assert.Equal(
            fate == LossFate.Destroyed ? EventKind.ArtifactDestroyed : EventKind.ArtifactLost,
            world.Chronicle.Events.Last(entry => entry.Subject == crown.Id).Kind);
    }

    /// <summary>
    /// The last copy of a book is worth looking for, and only the last. What comes back is another
    /// copy, past the limit on making them, and the lost one stays lost.
    /// </summary>
    [Fact]
    public void ARecoveredCopyLeavesTheLostOneLost()
    {
        (WorldState world, Settlement old, Settlement home, Figure finder) = Fixture();
        Artifact work = Book(world, home, finder);
        work.TomeContents!.CopyTo(2, old.Id, home.Id, illuminated: true);
        work.TomeContents.LoseCopyAt(old.Id, 5, "abandoned with the town", LossFate.LeftBehind);
        Assert.Null(LostThings.Sought(work));

        work.Lose(6, "wildfire", LossFate.Destroyed);
        LostThing thing = LostThings.Sought(work)!;
        Assert.Equal(new[] { home.Id, old.Id }, thing.Path);
        LostThings.BringHome(world, thing, finder, 40);

        Assert.False(work.IsExtant);
        Assert.Equal(2, work.TomeContents.Copies.Count);
        Assert.Equal(5, work.TomeContents.Copies[0].LostYear);
        TomeCopy back = work.TomeContents.Copies[1];
        Assert.True(back.IsExtant && back.Recovered && back.Illuminated);
        Assert.Equal((home.Id, old.Id), (back.SettlementId, back.SourceSettlementId));
        Assert.Null(LostThings.Sought(work));
    }

    /// <summary>A realm holds a reading again once a book that carries it stands in one of its towns.</summary>
    [Fact]
    public void AReadingComesBackWithTheLastBookThatCarriedIt()
    {
        (WorldState world, Settlement old, Settlement home, Figure finder) = Fixture();
        Figure author = world.Figures.First(figure => figure.Id != finder.Id);
        author.CivilizationId = old.CivilizationId;
        author.Claims.Add(new Claim(
            0, author.Id, old.CivilizationId, ClaimSubject.Comet(0), 1, ClaimRegister.Measured, "it returns"));
        Artifact work = Book(world, old, author);
        work.TomeContents!.Carries.Add(new ClaimRef(author.Id, 0));

        ClaimTransmission.Trace(world, 1);
        author.DeathYear = 2;
        work.Lose(3, "abandoned with the town", LossFate.LeftBehind);
        ClaimTransmission.Trace(world, 3);
        Assert.Empty(world.ClaimHoldings);

        LostThings.BringHome(world, LostThings.Sought(work)!, finder, 40);
        ClaimTransmission.Trace(world, 40);

        ClaimHolding held = Assert.Single(world.ClaimHoldings);
        Assert.Equal(home.CivilizationId, held.RealmId);
        Assert.Equal(work.Id, held.CarrierId);
    }

    /// <summary>A town that found its copy again and lost it a second time gives the second reason.</summary>
    [Fact]
    public void ASecondLossIsNotExplainedByTheFirst()
    {
        (WorldState world, Settlement old, Settlement home, Figure finder) = Fixture();
        finder.Claims.Add(new Claim(
            0, finder.Id, home.CivilizationId, ClaimSubject.Comet(0), 1, ClaimRegister.Measured, "it returns"));
        Artifact work = Book(world, home, finder);
        TomeContents contents = work.TomeContents!;
        contents.Carries.Add(new ClaimRef(finder.Id, 0));
        contents.CopyTo(2, old.Id, home.Id);
        finder.DeathYear = 2;
        work.Lose(3, "wildfire", LossFate.Destroyed);
        contents.LoseCopyAt(old.Id, 5, "in the sack", LossFate.LeftBehind);

        LostThings.TurnUp(world, LostThings.Sought(work)!, old, 20);
        ClaimTransmission.Trace(world, 20);
        contents.LoseCopyAt(old.Id, 30, "wildfire", LossFate.Destroyed);
        ClaimTransmission.Trace(world, 30);

        Assert.Equal(
            "its last local copy was lost (wildfire)",
            world.ClaimTransitions.Last(change => change.Kind == ClaimTransitionKind.Lost).Cause);
        Assert.Contains(world.Chronicle.Events, entry =>
            entry.Kind == EventKind.ArtifactFound && world.Narrate(entry).StartsWith("A copy of", StringComparison.Ordinal));
    }
}
