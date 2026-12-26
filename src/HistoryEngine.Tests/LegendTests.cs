using System.Globalization;
using System.Text.RegularExpressions;
using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.World;
using Xunit;
using Xunit.Abstractions;

namespace HistoryEngine.Tests;

/// <summary>
/// What a legend must be true of: a book somebody could read named its subject, it drifts from that
/// book and not from the record, and nothing in it says which account is right (#239).
/// </summary>
/// <remarks>The panel is run once and only read. Small cases take a world of their own.</remarks>
public sealed class LegendTests
{
    private static readonly ulong[] Panel = { 2, 7, 11, 42, 99 };

    private static readonly Lazy<WorldState[]> Worlds = new(
        () => Panel.Select(seed => HistoryRun.Execute(TestWorlds.Standard(seed)).World).ToArray());

    private readonly ITestOutputHelper _out;

    public LegendTests(ITestOutputHelper output) => _out = output;

    private static IEnumerable<(WorldState World, Artifact Book, TomeContents Tale)> Tales() =>
        Worlds.Value.SelectMany(world => world.Artifacts
            .Where(book => book.TomeContents?.Kind == TomeContentKind.Legend)
            .Select(book => (world, book, book.TomeContents!)));

    private static string Text(TomeContents contents) =>
        string.Join("\n", contents.Sections.Select(section => section.Text));

    [Fact]
    public void EveryLegendComesFromABookThatNamedItsSubject()
    {
        int seen = 0;
        foreach ((WorldState world, Artifact book, TomeContents tale) in Tales())
        {
            seen++;
            Figure subject = world.Figures[tale.SubjectId];
            Assert.NotEmpty(tale.Sources);
            Assert.True(book.CreatedYear - subject.DeathYear >= Legends.LivingMemory);

            FigureUndertaking work = world.Figures[book.CreatorId].Undertakings
                .Single(goal => goal.ProductId == book.Id);
            Assert.Equal(EventKind.ArtifactCreated, work.MotiveSourceKind);
            Assert.Contains(work.MotiveEntityId, tale.Sources);

            foreach (EntityId id in tale.Sources)
            {
                Artifact source = world.Artifacts[id];
                TomeContents older = source.TomeContents!;
                Assert.True(source.CreatedYear < book.CreatedYear);
                Assert.True(
                    older.SubjectId == subject.Id
                    || older.Sections.Exists(section => section.References.Contains(subject.Id)));
                Assert.True(
                    source.Provenance.Any(held => held.SettlementId == work.DestinationId)
                    || older.Copies.Exists(copy => copy.SettlementId == work.DestinationId),
                    $"{source.Name} was never kept where {book.Name} was written");
            }
        }

        _out.WriteLine($"{seen} legends");
        Assert.InRange(seen, 5, 30);
    }

    [Fact]
    public void NoLegendTellsOfAnythingLaterThanItselfOrGradesAnAccount()
    {
        foreach ((_, Artifact book, TomeContents tale) in Tales())
        {
            string text = Text(tale);
            foreach (Match number in Regex.Matches(text, @"\b\d+\b"))
            {
                Assert.True(int.Parse(number.Value, CultureInfo.InvariantCulture) <= book.CreatedYear, text);
            }

            Assert.DoesNotMatch(@"(?i)\b(true|truth|false|wrong|right|lie|lies|mistaken|actually|really)\b", text);
            Assert.StartsWith("This is a tale about ", tale.Sections[0].Text, StringComparison.Ordinal);
        }
    }

    [Fact]
    public void OnlyAnAccountOfALifeLeavesFactsToRetell()
    {
        foreach (Artifact book in Worlds.Value.SelectMany(world => world.Artifacts))
        {
            if (book.TomeContents is not { } contents) continue;

            bool legend = contents.Kind == TomeContentKind.Legend;
            Assert.Equal(legend || contents.Kind == TomeContentKind.Biography, contents.Told is not null);
            Assert.Equal(legend, contents.Sources.Count > 0);
        }
    }

    /// <summary>Legends stand in for other books of the same scribes, so a world holds no more of them.</summary>
    [Fact]
    public void LegendsKeepTheBooksUnderTheirCeilings()
    {
        List<TomeContents> all = Worlds.Value.SelectMany(world => world.Artifacts)
            .Where(book => book.TomeContents is not null)
            .Select(book => book.TomeContents!)
            .ToList();
        int copies = all.Sum(contents => contents.Copies.Count);
        _out.WriteLine($"{all.Count} books, {copies} copies");
        Assert.True(all.Count <= 196 && copies <= 320, $"{all.Count} books, {copies} copies");
    }

    /// <summary>A life, a tale from it and a tale from the tale: three accounts, no two of them alike.</summary>
    [Fact]
    public void EachRetellingStartsFromTheLastOne()
    {
        (WorldState world, Settlement town, Figure tobbin, Figure marrow) = Remembered();
        int death = tobbin.DeathYear!.Value;
        TomeContents life = WrittenLives.Compose(
            world, town, tobbin, death, new Pcg32(3), 0.9, new BookHands(marrow, null));
        Artifact first = Keep(world, town, "Book of Tobbin", life, death);

        TomeContents tale = Legends.Compose(world, town, tobbin, first.Id, death + 60, new Pcg32(5), marrow);
        Artifact second = Keep(world, town, "Legend of Tobbin", tale, death + 60);
        TomeContents again = Legends.Compose(world, town, tobbin, second.Id, death + 120, new Pcg32(8), marrow);

        Assert.Equal(new[] { first.Id }, tale.Sources);
        Assert.Equal(new[] { first.Id, second.Id }, again.Sources);

        // One or two things change from the account before, and the rest is taken over as it stood.
        Assert.InRange(Changes(life.Told!, tale.Told!), 1, 2);
        Assert.InRange(Changes(tale.Told!, again.Told!), 1, 2);
        Assert.NotEqual(0, Changes(life.Told!, again.Told!));
        Assert.Contains("Hardly anybody was left who knew him.", Text(tale), StringComparison.Ordinal);
        Assert.Contains("Nobody was left who knew him.", Text(again), StringComparison.Ordinal);

        static int Changes(LifeTold one, LifeTold two) =>
            (one.Turn == two.Turn ? 0 : 1)
            + (one.Motive == two.Motive ? 0 : 1)
            + (one.CompanionId == two.CompanionId ? 0 : 1)
            + (one.Ending == two.Ending ? 0 : 1);
    }

    /// <summary>However often it is retold, a tale touches nothing but its own words.</summary>
    [Fact]
    public void ALegendChangesNoFact()
    {
        (WorldState world, Settlement town, Figure tobbin, Figure marrow) = Remembered();
        int events = world.Chronicle.Events.Count;
        (int? died, int born, string name) = (tobbin.DeathYear, tobbin.BirthYear, tobbin.Name);

        LifeTold told = LifeTold.Nothing;
        for (int i = 0; i < 200; i++) told = Legends.Retell(world, town, tobbin, told, new Pcg32((ulong)i));

        Assert.Equal(events, world.Chronicle.Events.Count);
        Assert.Equal((died, born, name), (tobbin.DeathYear, tobbin.BirthYear, tobbin.Name));
        Assert.All(
            new[] { told.Turn?.Year, told.Ending?.Year },
            year => Assert.True(year is not int one || (one >= Math.Max(1, born) && one <= died)));
    }

    /// <summary>The number of works that name somebody decides, and an office they held does not.</summary>
    [Fact]
    public void WhoeverMoreBooksNameIsRememberedSooner()
    {
        (WorldState world, Settlement town, Figure tobbin, _) = Remembered();
        int year = 150;
        foreach (Artifact work in Shelves.Of(world, town.Id)) work.Lose(year, "in a fire", LossFate.Destroyed);
        Assert.Null(Look(0));

        Figure quell = Add(world, "Quell", 5, 50);
        Keep(world, town, "Annals", Naming(tobbin, quell), 60);
        for (int i = 0; i < 4; i++) Keep(world, town, "Annals", Naming(tobbin), 60);

        int often = 0, seldom = 0;
        for (int i = 0; i < 2000; i++)
        {
            if (Look(i) is not { } found) continue;
            if (found.Subject.Id == tobbin.Id) often++;
            else if (found.Subject.Id == quell.Id) seldom++;
            else Assert.Fail("Nobody else is in a book here.");
        }

        _out.WriteLine($"{often} and {seldom}");
        Assert.InRange(often + seldom, 700, 900);
        Assert.True(often > seldom * 3 && seldom > 0);

        Legends.Found? Look(int roll) => Legends.Find(world, town, year, new Pcg32((ulong)roll));

        TomeContents Naming(params Figure[] people) => new(
            TomeContentKind.Annals, town.Id, EntityId.None,
            new[] { new TomeSection("Entries", "Names.", people.Select(one => one.Id).ToArray()) }, 60);
    }

    [Fact]
    public void ASecondLegendOfOnePersonHasAnotherName()
    {
        (WorldState world, Settlement town, Figure tobbin, Figure marrow) = Remembered();
        var names = new List<string>();
        for (int i = 0; i < 5; i++)
        {
            var contents = new TomeContents(
                TomeContentKind.Legend, tobbin.Id, EntityId.None, Array.Empty<TomeSection>(), 100);
            names.Add(Treasures.Create(
                world, town, ArtifactKind.Tome, marrow.Id, EntityId.None, 100, marrow.Id, contents).Name);
        }

        Assert.Equal(
            new[] { "Legend of Tobbin", "Tale of Tobbin", "Lay of Tobbin", "Saga of Tobbin", "Second Legend of Tobbin" },
            names);
    }

    /// <summary>A small world with Tobbin, who died in 50, and Marrow, who was his friend.</summary>
    private static (WorldState World, Settlement Town, Figure Tobbin, Figure Marrow) Remembered()
    {
        WorldState world = HistoryRun.Execute(TestWorlds.Small()).World;
        Settlement town = world.Settlements.First(item => item.IsActive);
        Figure tobbin = Add(world, "Tobbin", 5, 50);
        Figure marrow = Add(world, "Marrow", 8, null);
        marrow.Bonds.Add(new FigureBond(tobbin.Id, 25, EventKind.FigureMarried, tobbin.Id, town.Id)
        {
            Kinds = BondKind.Friend,
        });
        return (world, town, tobbin, marrow);
    }

    private static Artifact Keep(WorldState world, Settlement town, string name, TomeContents contents, int year)
    {
        var book = new Artifact(world.Artifacts.NextId, name, ArtifactKind.Tome, town.Id, year)
        {
            TomeContents = contents,
        };
        world.Artifacts.Add(book);
        return book;
    }

    private static Figure Add(WorldState world, string name, int born, int? died)
    {
        var figure = new Figure(
            world.Figures.NextId, world.Civilizations.First().Id, world.Cultures.First().Id, name, Sex.Male, born)
        {
            DeathYear = died,
        };
        world.Figures.Add(figure);
        return figure;
    }
}
