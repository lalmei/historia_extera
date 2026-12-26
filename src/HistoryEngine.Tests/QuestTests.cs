using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.World;
using Xunit;
using Xunit.Abstractions;

namespace HistoryEngine.Tests;

/// <summary>
/// What a search for a lost thing must be true of: it has a tie behind it, it asks before it digs,
/// and what it learned is there for the next one (#229).
/// </summary>
/// <remarks>
/// Three centuries leave almost nothing to look for, so the panel here is two seeds at six. It is run
/// once and only read.
/// </remarks>
public sealed class QuestTests
{
    private static readonly ulong[] Panel = { 7, 42 };

    private static readonly Lazy<WorldState[]> Worlds = new(() => Panel
        .AsParallel().AsOrdered()
        .Select(seed => HistoryRun.Execute(TestWorlds.Standard(seed) with { Years = 600 }).World)
        .ToArray());

    private readonly ITestOutputHelper _out;

    public QuestTests(ITestOutputHelper output) => _out = output;

    private static IEnumerable<(Figure Seeker, FigureUndertaking Quest)> In(WorldState world) =>
        world.Figures.SelectMany(figure => figure.Undertakings
            .Where(item => item.Kind == UndertakingKind.Quest)
            .Select(item => (figure, item)));

    /// <summary>The loss a quest was about: the last one before it began.</summary>
    private static (int Year, LossFate? Fate) LossBefore(Artifact work, int year)
    {
        ArtifactHolding? original = work.Provenance.LastOrDefault(entry =>
            entry.SettlementId.IsNone && entry.Year <= year);
        if (original?.Fate == LossFate.LeftBehind) return (original.Year, original.Fate);

        TomeCopy copy = work.TomeContents!.Copies
            .Where(item => item.LostYear <= year && item.LostFate == LossFate.LeftBehind)
            .OrderBy(item => item.LostYear)
            .Last();
        return (copy.LostYear!.Value, copy.LostFate);
    }

    [Fact]
    public void EveryLossHasAFateAndOnlyWhatWasLeftIsSought()
    {
        int sought = 0;
        foreach (WorldState world in Worlds.Value)
        {
            foreach (Artifact work in world.Artifacts)
            {
                foreach (ArtifactHolding entry in work.Provenance)
                {
                    Assert.Equal(entry.SettlementId.IsNone, entry.Fate is not null);
                }

                foreach (TomeCopy copy in work.TomeContents?.Copies ?? new List<TomeCopy>())
                {
                    Assert.Equal(copy.IsExtant, copy.LostFate is null);
                }

                Assert.Equal(work.IsExtant, work.Fate is null);
            }

            foreach ((_, FigureUndertaking quest) in In(world))
            {
                sought++;
                Assert.Equal(LossFate.LeftBehind, LossBefore(world.Artifacts[quest.TargetId], quest.StartYear).Fate);
            }
        }

        Assert.True(sought > 0, "nobody in the panel ever went after anything");
    }

    /// <summary>Somebody was asked or something was read before anybody searched, and the search was at the right place.</summary>
    [Fact]
    public void NobodyWalksStraightToWhatWasLost()
    {
        int searches = 0;
        foreach (WorldState world in Worlds.Value)
        {
            var all = In(world).ToList();
            foreach ((Figure seeker, FigureUndertaking quest) in all)
            {
                Assert.Equal(QuestLeg.Start, quest.Steps[0].Leg);
                Assert.All(quest.Steps, step => Assert.NotNull(step.Leg));
                Assert.All(quest.Steps, step =>
                    Assert.True(step.LeadId.IsNone || world.Settlements.Contains(step.LeadId)));

                (int lost, _) = LossBefore(world.Artifacts[quest.TargetId], quest.StartYear);
                foreach (UndertakingStep search in quest.Steps.Where(step => step.Leg == QuestLeg.Search))
                {
                    searches++;
                    Assert.Contains(all, other =>
                        other.Quest.TargetId == quest.TargetId
                        && other.Quest.StartYear >= lost
                        && other.Quest.Steps.Any(step =>
                            step.Leg is QuestLeg.Ask or QuestLeg.Read
                            && step.SourceKind == EventKind.JourneyMade
                            && step.Year < search.Year));
                }

                // Every step on the road is a journey the seeker made, and the other way round.
                Assert.Equal(
                    seeker.Undertakings.Where(item => item.Kind == UndertakingKind.Quest)
                        .Sum(item => item.Steps.Count(step => step.Leg != QuestLeg.Start)),
                    seeker.Journeys.Count(journey => journey.Kind == JourneyKind.Quest));
            }
        }

        Assert.True(searches > 0);
    }

    /// <summary>One seeker at a time, nobody asked twice, and the thing found is the thing sought.</summary>
    [Fact]
    public void ATrailIsFollowedByOnePersonAtATimeAndNobodyIsAskedTwice()
    {
        int found = 0;
        int lost = 0;
        foreach (WorldState world in Worlds.Value)
        {
            foreach (var trail in In(world).GroupBy(item => item.Quest.TargetId))
            {
                List<FigureUndertaking> quests = trail.Select(item => item.Quest).OrderBy(item => item.StartYear).ToList();
                for (int i = 1; i < quests.Count; i++) Assert.True(quests[i - 1].EndYear <= quests[i].StartYear);

                foreach (var since in quests.GroupBy(quest =>
                    LossBefore(world.Artifacts[quest.TargetId], quest.StartYear).Year))
                {
                    List<EntityId> asked = since.SelectMany(quest => quest.Steps)
                        .Where(step => step.Leg is QuestLeg.Ask or QuestLeg.Read
                            && step.SourceKind == EventKind.JourneyMade)
                        .Select(step => step.SubjectId)
                        .ToList();
                    Assert.Equal(asked.Distinct().Count(), asked.Count);
                }
            }

            foreach ((Figure seeker, FigureUndertaking quest) in In(world))
            {
                if (quest.State is UndertakingState.Failed or UndertakingState.Abandoned) lost++;
                if (quest.State != UndertakingState.Succeeded) continue;

                found++;
                Artifact work = world.Artifacts[quest.TargetId];
                Assert.True(
                    work.Provenance.Any(entry => entry.Year == quest.EndYear && entry.OwnerId == seeker.Id)
                    || work.TomeContents!.Copies.Any(copy => copy.Recovered && copy.Year == quest.EndYear));
                Assert.Contains(world.Chronicle.Events, entry =>
                    entry.Kind == EventKind.ArtifactRecovered
                    && entry.Year == quest.EndYear
                    && entry.Subject == work.Id
                    && entry.Object == seeker.Id);
            }
        }

        _out.WriteLine($"{found} found, {lost} came to nothing");
        Assert.True(found > 0, "nothing in the panel was ever brought back");
        Assert.True(lost > found, "most searches must come to nothing");
    }

    /// <summary>
    /// One heir fails, and the next starts from what the first learned and finds it.
    /// </summary>
    /// <remarks>
    /// Two heirs who live in different towns, and a thing left in a third. The road is taken as safe:
    /// this is about what a trail keeps, and the road is tested elsewhere. Things are lost one after
    /// another until one is found by its second seeker, because which search succeeds is a roll.
    /// </remarks>
    [Fact]
    public void ASecondSeekerStartsWhereTheFirstStopped()
    {
        WorldState world = HistoryRun.Execute(TestWorlds.Small()).World;
        int year = world.EndYear;
        world.Now = new Stamp(year, 0);

        List<Figure> grown = world.Figures.Where(figure =>
            figure.IsAlive
            && figure.AgeIn(year) is >= Succession.MajorityAge and < 35
            && !Succession.HoldsAThrone(world, figure)
            && LifeStories.Fitness(figure, year) > 0.0
            && !figure.IsAwayAt(world.Now)).ToList();
        foreach (Figure figure in grown) figure.Undertakings.Clear();

        Figure first = grown[0];
        Figure second = grown.First(figure => world.ResidenceOf(figure) != world.ResidenceOf(first));
        Settlement lies = world.Settlements.First(town =>
            town.IsActive && town.Id != world.ResidenceOf(first) && town.Id != world.ResidenceOf(second));
        Figure owner = world.Figures.First(figure =>
            !figure.IsAlive && figure.ChildIds.Count == 0 && figure.SpouseIds.Count == 0 && figure.Bonds.Count == 0);
        owner.ChildIds.Add(first.Id);
        owner.ChildIds.Add(second.Id);

        for (int attempt = 0; attempt < 40; attempt++)
        {
            Artifact jewel = Treasures.Create(
                world, lies, ArtifactKind.Jewel, EntityId.None, EntityId.None, year);
            jewel.Transfer(lies.Id, owner.Id, year, "inherited");
            jewel.Lose(year, "in the sack", LossFate.LeftBehind);

            FigureUndertaking one = Try(jewel, year);
            if (one.State != UndertakingState.Failed) { Forget(); continue; }

            Assert.Equal("nothing was found where the trail ended", one.Outcome);
            FigureUndertaking two = Try(jewel, one.EndYear!.Value + 1);
            if (two.State != UndertakingState.Succeeded) { Forget(); continue; }

            Assert.Contains(two.Steps, step =>
                step.Leg == QuestLeg.Start && world.Figures.Contains(step.SubjectId) && step.SubjectId != owner.Id);
            Assert.DoesNotContain(two.Steps, step => step.Leg is QuestLeg.Ask or QuestLeg.Read);
            Assert.Equal("found it", two.Steps[^1].Outcome);
            Assert.True(jewel.IsExtant);
            return;
        }

        Assert.Fail("No second seeker ever succeeded.");

        void Forget()
        {
            first.Undertakings.Clear();
            second.Undertakings.Clear();
        }

        FigureUndertaking Try(Artifact thing, int from)
        {
            Assert.True(Quests.Send(world, LostThings.Sought(thing)!, from));
            Figure seeker = grown.Single(figure => Undertakings.Current(figure) is { Kind: UndertakingKind.Quest });
            FigureUndertaking quest = Undertakings.Current(seeker)!;
            for (int now = from + 1; quest.State == UndertakingState.Active; now++)
            {
                EntityId home = world.ResidenceOf(seeker);
                if (Quests.Next(world, seeker, quest, home, now) is not { } lead) continue;
                var journey = new Journey(
                    JourneyKind.Quest, new Stamp(now, 0), home, lead.DestinationId, thing.Id, 10, new Stamp(now, 10));
                Quests.NoteJourney(world, seeker, quest, lead, journey, now);
            }

            return quest;
        }
    }

    /// <summary>What a town comes on by chance was left on its own ground, and nobody goes on looking for it.</summary>
    [Fact]
    public void AChanceFindIsUnderTheTownThatMadeItAndEndsTheSearch()
    {
        foreach (WorldState world in Worlds.Value)
        {
            foreach (var found in world.Chronicle.Events.Where(entry =>
                entry.Kind == EventKind.ArtifactFound && entry.Location.Kind == EntityKind.Settlement))
            {
                Artifact work = world.Artifacts[found.Subject];
                Assert.DoesNotContain(In(world), item =>
                    item.Quest.TargetId == work.Id
                    && item.Quest.StartYear < found.Year
                    && (item.Quest.EndYear is null || item.Quest.EndYear > found.Year));
            }
        }

        WorldState small = HistoryRun.Execute(TestWorlds.Small()).World;
        int year = small.EndYear;
        small.Now = new Stamp(year, 0);
        Settlement town = small.Settlements.First(item => item.IsActive);
        Artifact sword = Treasures.Create(small, town, ArtifactKind.Weapon, EntityId.None, EntityId.None, year);
        sword.Lose(year, "in the sack", LossFate.LeftBehind);
        Figure seeker = small.Figures.First(figure => figure.IsAlive && Undertakings.Current(figure) is null);
        FigureUndertaking quest = Undertakings.Start(
            small, seeker, UndertakingKind.Quest, year, "the search for a lost weapon", sword.Id, town.Id,
            EntityId.None, 1, MemoryKind.Ambition, sword.Id, EventKind.ArtifactLost, year + Quests.YearsAllowed);

        // A burned thing under the same town never comes up, however long it is given.
        Artifact burned = Treasures.Create(small, town, ArtifactKind.Jewel, EntityId.None, EntityId.None, year);
        burned.Lose(year, "in the sack", LossFate.Destroyed);
        for (int now = year + 1; !sword.IsExtant && now < year + 40_000; now++) LostThings.Unearth(small, now);

        Assert.Equal(town.Id, sword.HolderId);
        Assert.False(burned.IsExtant);
        Assert.Equal(UndertakingState.Failed, quest.State);
        Assert.Equal("somebody else had found it", quest.Outcome);
        Assert.Contains(small.Chronicle.Events, entry =>
            entry.Kind == EventKind.ArtifactFound && entry.Subject == sword.Id && entry.Location == town.Id);
    }

    /// <summary>A robbed seeker has learned nothing, and a thing nobody has a tie to calls nobody.</summary>
    [Fact]
    public void ARobbedSeekerHasLearnedNothing()
    {
        int robbed = 0;
        foreach (WorldState world in Worlds.Value)
        {
            foreach ((_, FigureUndertaking quest) in In(world))
            {
                foreach (UndertakingStep step in quest.Steps.Where(step => step.SourceKind == EventKind.JourneyWaylaid))
                {
                    robbed++;
                    Assert.True(step.LeadId.IsNone);
                }
            }
        }

        _out.WriteLine($"{robbed} legs ended on the road");

        WorldState small = HistoryRun.Execute(TestWorlds.Small()).World;
        small.Now = new Stamp(small.EndYear, 0);
        Settlement town = small.Settlements.First(item => item.IsActive);
        Artifact sword = Treasures.Create(
            small, town, ArtifactKind.Weapon, EntityId.None, EntityId.None, small.EndYear);
        sword.Lose(small.EndYear, "in the sack", LossFate.LeftBehind);
        Assert.False(Quests.Send(small, LostThings.Sought(sword)!, small.EndYear));
    }

    [Theory]
    [InlineData(0, 0.20)]
    [InlineData(1, 0.30)]
    [InlineData(3, 0.50)]
    [InlineData(9, 0.50)]
    public void EarlierSearchesRaiseTheNextUpToHalf(int earlier, double expected) =>
        Assert.Equal(expected, Quests.SearchChance(earlier), 9);
}
