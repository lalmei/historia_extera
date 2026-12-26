using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.World;
using Xunit;
using Xunit.Abstractions;

namespace HistoryEngine.Tests;

/// <summary>
/// What a work begun by a recorded person must be true of: somebody had a reason to want it, it
/// ends, and what it leaves is a thing the record holds (#144).
/// </summary>
/// <remarks>
/// The panel is run once and only read. The tests that need somebody to die at the bench take a
/// small world of their own, because they change it.
/// </remarks>
public sealed class CommissionTests
{
    private static readonly ulong[] Panel = { 2, 7, 11, 42, 99 };

    private static readonly Lazy<WorldState[]> Worlds = new(
        () => Panel.Select(seed => HistoryRun.Execute(TestWorlds.Standard(seed)).World).ToArray());

    private readonly ITestOutputHelper _out;

    public CommissionTests(ITestOutputHelper output) => _out = output;

    private static IEnumerable<(Figure Maker, FigureUndertaking Work)> Works(WorldState world) =>
        world.Figures.SelectMany(figure => figure.Undertakings
            .Where(item => Undertakings.IsWork(item.Kind))
            .Select(item => (figure, item)));

    /// <summary>No work without a sponsor or a subject, and no reason the chronicle does not hold.</summary>
    [Fact]
    public void EveryWorkHasSomebodyBehindItAndAReasonInTheChronicle()
    {
        int seen = 0;
        foreach (WorldState world in Worlds.Value)
        {
            foreach ((Figure maker, FigureUndertaking work) in Works(world))
            {
                seen++;
                Assert.True(world.Settlements.Contains(work.DestinationId));
                Assert.NotEqual(maker.Id, work.TargetId);
                Assert.NotEqual(maker.Id, work.SponsorId);

                if (work.Kind == UndertakingKind.Commission)
                {
                    Assert.True(world.Figures.Contains(work.TargetId));
                    Assert.True(world.Figures.Contains(work.SponsorId));
                    Assert.NotNull(work.Making);
                }
                else if (work.Kind == UndertakingKind.Composition)
                {
                    Assert.True(
                        world.Figures.Contains(work.TargetId)
                        || world.Artifacts.Contains(work.TargetId)
                        || Manuals.KindOf(work) is not null);
                }

                Assert.True(
                    world.Chronicle.Events.Any(entry =>
                        entry.Kind == work.MotiveSourceKind
                        && entry.Year <= work.StartYear
                        && Mentions(entry, work.MotiveEntityId)),
                    $"{maker.FullName}: {work.Objective} rests on a {work.MotiveSourceKind} about "
                    + $"{work.MotiveEntityId} that nobody recorded");
            }
        }

        Assert.True(seen > 0, "nobody in the panel ever began a work");
    }

    private static bool Mentions(HistoryEvent entry, EntityId id) =>
        entry.Subject == id
        || entry.Object == id
        || entry.Location == id
        || (entry.Extra?.Contains(id) ?? false);

    /// <summary>One goal at a time, a rest between works, and none left open by the dead.</summary>
    [Fact]
    public void NoWorkOverlapsAnotherGoalOrOutlivesItsMaker()
    {
        foreach (WorldState world in Worlds.Value)
        {
            foreach ((Figure maker, FigureUndertaking work) in Works(world))
            {
                Assert.False(!maker.IsAlive && work.State == UndertakingState.Active);
                Assert.True(maker.DeathYear is not int died || (work.EndYear ?? died) <= died);

                foreach (FigureUndertaking other in maker.Undertakings)
                {
                    if (ReferenceEquals(other, work) || other.StartYear < work.StartYear) continue;
                    Assert.True(work.EndYear is int ended && other.StartYear > ended);

                    if (work.Kind != UndertakingKind.Masterpiece
                        && other.Kind is UndertakingKind.Commission or UndertakingKind.Composition)
                    {
                        Assert.True(other.StartYear - work.EndYear >= Commissions.RestYears);
                    }
                }
            }
        }
    }

    /// <summary>The finished thing exists, where and by whom the goal says; an unfinished one names none.</summary>
    [Fact]
    public void AFinishedWorkIsAThingTheRecordHolds()
    {
        int finished = 0;
        foreach (WorldState world in Worlds.Value)
        {
            foreach ((Figure maker, FigureUndertaking work) in Works(world))
            {
                if (work.State != UndertakingState.Succeeded || work.Kind == UndertakingKind.Masterpiece)
                {
                    Assert.True(work.ProductId.IsNone);
                    if (work.State == UndertakingState.Succeeded) Assert.Equal(Grades.Top, maker.Grade);
                    continue;
                }

                finished++;
                Artifact made = world.Artifacts[work.ProductId];
                Assert.Equal(maker.Id, made.CreatorId);
                Assert.Equal(work.DestinationId, made.OriginSettlementId);
                Assert.Equal(work.EndYear, made.CreatedYear);

                if (work.Kind == UndertakingKind.Commission)
                {
                    Assert.Equal(work.SponsorId, made.PatronId);
                    Assert.Equal(work.Making, made.Kind);
                    Assert.Contains(maker.Craft, Makers.CraftsFor(made.Kind));
                }
                else
                {
                    Assert.Equal(ArtifactKind.Tome, made.Kind);
                    // A manual is about no one: it is named for whoever wrote down what they know.
                    Assert.Equal(
                        Manuals.KindOf(work) is null ? work.TargetId : maker.Id,
                        made.TomeContents!.SubjectId);
                }
            }
        }

        Assert.True(finished > 0, "nothing begun in the panel was ever finished");
    }

    /// <summary>A book written for somebody else is on its author's page as well as on theirs.</summary>
    [Fact]
    public void ABookAskedOfAScribeNamesBoth()
    {
        int asked = 0;
        foreach (WorldState world in Worlds.Value)
        {
            foreach (HistoryEvent entry in world.Chronicle.Events)
            {
                if (entry.Kind != EventKind.ArtifactCreated) continue;
                Artifact book = world.Artifacts[entry.Subject];
                if (book.Kind != ArtifactKind.Tome || book.CreatorId.IsNone) continue;
                Assert.Contains(book.CreatorId, entry.References());
                if (book.CreatorId == book.PatronId) continue;

                asked++;
                Assert.Contains("Wrote", Narration.Render(entry, world.NameOf, book.CreatorId));
                Assert.DoesNotContain("Wrote", Narration.Render(entry, world.NameOf, book.PatronId));
            }
        }

        Assert.True(asked > 0, "no scribe in the panel was asked for a book");
    }

    /// <summary>A town with no place left begins nothing, however long it is asked.</summary>
    /// <remarks>
    /// Asked of the finished worlds with every town's limit taken up by work in hand. The second half
    /// is what makes the first mean anything: the same people with the places free do begin works.
    /// </remarks>
    [Fact]
    public void WorkInHandHoldsItsPlaceInTheTown()
    {
        const int years = 60;
        WorldState full = HistoryRun.Execute(TestWorlds.Standard(7)).World;
        int before = Works(full).Count();

        var taken = new OpenWorks();
        foreach (Settlement town in full.Settlements)
        {
            for (int i = 0; i < Treasures.TreasuryLimit; i++)
            {
                taken.Add(Goal(UndertakingKind.Commission, town.Id));
            }

            int books = Shelves.Limit(HousesOfLetters.At(full, town.Id));
            for (int i = 0; i < books; i++)
            {
                taken.Add(Goal(UndertakingKind.Composition, town.Id));
            }

            Assert.Equal((books, Treasures.TreasuryLimit), taken.At(town.Id));
        }

        Ask(full, taken);
        Assert.Equal(before, Works(full).Count());

        Ask(full, new OpenWorks());
        Assert.True(Works(full).Count() > before, "the same people begin nothing with the places free");

        static void Ask(WorldState world, OpenWorks open)
        {
            for (int year = world.EndYear + 1; year <= world.EndYear + years; year++)
            {
                world.Now = new Stamp(year, 0);
                Commissions.Order(world, year, open);
                Commissions.Compose(world, year, open);
            }
        }
    }

    /// <summary>A manual finds room in a university past the twelve works of a town without a house.</summary>
    [Fact]
    public void AManualIsHeldToTheLimitOfTheHouseItIsWrittenIn()
    {
        const int years = 40;
        WorldState world = HistoryRun.Execute(TestWorlds.Standard(7)).World;
        foreach (Settlement town in world.Settlements)
        {
            if (!town.IsActive || HousesOfLetters.At(world, town.Id) is not null) continue;
            Figure ruler = world.Figures[world.Civilizations[town.CivilizationId].RulerIds[^1]];
            HousesOfLetters.Found(world, town, HouseOfLettersKind.University, ruler, world.EndYear);
        }

        int before = Works(world).Count();
        Ask(town => Shelves.Limit(HousesOfLetters.At(world, town)));
        Assert.Equal(before, Works(world).Count());

        Ask(_ => Tomes.LibraryLimit);
        Assert.True(Works(world).Count() > before, "nobody wrote a manual in a university with room for it");

        void Ask(Func<EntityId, int> books)
        {
            var open = new OpenWorks();
            foreach (Settlement town in world.Settlements)
            {
                int kept = Shelves.Of(world, town.Id).Count;
                for (int i = kept; i < books(town.Id); i++) open.Add(Goal(UndertakingKind.Composition, town.Id));
            }

            for (int year = world.EndYear + 1; year <= world.EndYear + years; year++)
            {
                world.Now = new Stamp(year, 0);
                Commissions.Teach(world, year, open);
            }
        }
    }

    [Fact]
    public void ADeadSponsorsHeirKeepsTheOrderOrDropsIt()
    {
        int kept = 0;
        int dropped = 0;

        foreach (ulong seed in new ulong[] { 7, 11, 42 })
        {
            WorldState world = HistoryRun.Execute(TestWorlds.Small(seed)).World;
            int year = world.EndYear;

            // One maker is enough for all of them: each order is opened, answered and closed in turn.
            (Figure maker, Settlement town) = Hand(world);
            foreach (Figure sponsor in world.Figures.Where(figure => figure.IsAlive).ToList())
            {
                if (sponsor.Id == maker.Id || !maker.IsAlive) continue;

                Figure? heir = world.Figures.Contains(Treasures.HeirTo(world, sponsor, year))
                    ? world.Figures[Treasures.HeirTo(world, sponsor, year)]
                    : null;
                FigureUndertaking work = Order(world, maker, sponsor, town, year);
                sponsor.DeathYear = year;
                Commissions.Advance(world, year + 1);

                if (heir is null || heir.Id == maker.Id)
                {
                    Assert.Equal(UndertakingState.Failed, work.State);
                    Assert.Equal("whoever ordered it died and left nobody to take it", work.Outcome);
                }
                else if (work.State == UndertakingState.Active)
                {
                    kept++;
                    Assert.Equal(heir.Id, work.SponsorId);
                    Assert.Equal(sponsor.Id, work.TargetId);
                    Assert.Contains(work.Steps, step =>
                        step.SourceKind == EventKind.FigureDied && step.SubjectId == heir.Id);
                }
                else
                {
                    dropped++;
                    Assert.Equal("whoever ordered it died and the heir would not pay", work.Outcome);
                    Assert.Contains(maker.Memories, memory =>
                        memory.Kind == MemoryKind.Humiliation
                        && memory.SourceKind == EventKind.UndertakingFailed);
                }

                // Out of the way of the next one, and the sponsor back among the living.
                work.State = UndertakingState.Failed;
                sponsor.DeathYear = null;
            }
        }

        Assert.True(kept > 0 && dropped > 0, $"{kept} kept, {dropped} dropped: one answer never came");
    }

    [Fact]
    public void AWorkEndsWithItsMaker()
    {
        WorldState world = HistoryRun.Execute(TestWorlds.Small()).World;
        (Figure maker, Settlement town) = Hand(world);
        Figure sponsor = world.Figures.First(figure => figure.IsAlive && figure.Id != maker.Id);
        FigureUndertaking work = Order(world, maker, sponsor, town, world.EndYear);
        int objects = world.Artifacts.Count;

        Houses.Die(world, maker, world.EndYear, DeathCause.Illness);
        Commissions.Advance(world, world.EndYear + 1);

        Assert.Equal(UndertakingState.Abandoned, work.State);
        Assert.Equal("death came first", work.Outcome);
        Assert.True(work.ProductId.IsNone);
        Assert.Equal(objects, world.Artifacts.Count);
    }

    [Fact]
    public void AWorkEndsWithTheTownThatWouldHaveKeptIt()
    {
        WorldState world = HistoryRun.Execute(TestWorlds.Small()).World;
        (Figure maker, Settlement town) = Hand(world);
        Figure sponsor = world.Figures.First(figure => figure.IsAlive && figure.Id != maker.Id);
        FigureUndertaking work = Order(world, maker, sponsor, town, world.EndYear);

        town.Tier = SettlementTier.Village;
        Commissions.Advance(world, world.EndYear + 1);

        Assert.Equal(UndertakingState.Failed, work.State);
        Assert.Equal("the town could no longer keep such work", work.Outcome);
    }

    /// <summary>What the panel makes, held to the ceiling the design was accepted with.</summary>
    /// <remarks>
    /// Before this, the panel made 53 objects and 131 books. Half as many again is the most it may
    /// make, or fame stops meaning anything, and a quarter of what is begun must come to nothing.
    /// The share of lives with nothing of their own is reported and not asserted: nearly every master
    /// already held a seat in the guild, so a masterpiece does not move it.
    /// </remarks>
    [Fact]
    public void ThePanelMakesAtMostHalfAsMuchAgain()
    {
        int objects = 0;
        int books = 0;
        var ended = new Dictionary<UndertakingKind, (int Done, int Lost, int Open, int Years)>();

        foreach (WorldState world in Worlds.Value)
        {
            objects += world.Artifacts.Count(artifact => artifact.Kind != ArtifactKind.Tome);
            books += world.Artifacts.Count(artifact => artifact.Kind == ArtifactKind.Tome);

            foreach ((_, FigureUndertaking work) in Works(world))
            {
                (int done, int lost, int open, int years) = ended.GetValueOrDefault(work.Kind);
                if (work.State == UndertakingState.Active) open++;
                else if (work.State == UndertakingState.Succeeded) done++;
                else lost++;

                ended[work.Kind] = (done, lost, open, years + ((work.EndYear ?? work.StartYear) - work.StartYear));
            }
        }

        _out.WriteLine($"{objects} objects and {books} books across the panel");
        foreach ((UndertakingKind kind, (int done, int lost, int open, int years)) in ended.OrderBy(pair => pair.Key))
        {
            _out.WriteLine(
                $"{kind}: {done + lost + open} begun, {done} finished, {lost} not, {open} still open, "
                + $"{(double)years / Math.Max(1, done + lost):F1} years on average");
        }

        Assert.InRange(objects, 1, 53 * 3 / 2);
        Assert.InRange(books, 1, 131 * 3 / 2);

        (int made, int unmade, _, _) = ended[UndertakingKind.Commission];
        (int written, int unwritten, _, _) = ended[UndertakingKind.Composition];
        Assert.True((unmade + unwritten) * 4 >= made + unmade + written + unwritten);

        (int admitted, int turned, _, _) = ended[UndertakingKind.Masterpiece];
        // Over fifteen seeds 17% are lost. These five draw 21% since towns stopped being founded in the sea.
        Assert.True(turned * 4 < admitted + turned, $"{turned} masterpieces lost against {admitted}");
    }

    /// <summary>Somebody grown, idle and at home in the largest place of a small world, made a master.</summary>
    /// <remarks>
    /// The town is raised to a town and the craft to one it can support, because a world this small
    /// need not hold either. Everything the work then reads is what a real one would.
    /// </remarks>
    private static (Figure Maker, Settlement Town) Hand(WorldState world)
    {
        world.Now = new Stamp(world.EndYear, 0);
        foreach (Settlement town in world.Settlements
            .Where(item => item.IsActive)
            .OrderByDescending(item => item.Population))
        {
            Figure? maker = world.Figures.FirstOrDefault(figure =>
                figure.IsAlive
                && figure.AgeIn(world.EndYear) >= Succession.MajorityAge
                && world.ResidenceOf(figure) == town.Id
                && figure.Craft != Craft.None
                && figure.SpouseId.IsNone
                && Undertakings.Current(figure) is null);
            if (maker is null) continue;

            town.Tier = SettlementTier.Town;
            if (Crafts.Supports(world, town, maker.Craft)) return (maker, town);
        }

        throw new InvalidOperationException("No craftsman in this world could be given a work.");
    }

    private static FigureUndertaking Order(
        WorldState world, Figure maker, Figure sponsor, Settlement town, int year) =>
        Undertakings.Start(
            world,
            maker,
            UndertakingKind.Commission,
            year,
            "a jewel for a marriage",
            sponsor.Id,
            town.Id,
            EntityId.None,
            4,
            MemoryKind.Marriage,
            sponsor.Id,
            EventKind.FigureMarried,
            year + 9,
            sponsor: sponsor.Id,
            making: ArtifactKind.Jewel);

    private static FigureUndertaking Goal(UndertakingKind kind, EntityId town) => new(
        0,
        kind,
        1,
        "a work in hand",
        EntityId.None,
        town,
        EntityId.None,
        1,
        MemoryKind.Ambition,
        town,
        EventKind.UndertakingStarted,
        2);
}
