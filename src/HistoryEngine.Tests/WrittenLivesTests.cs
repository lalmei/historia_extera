using System.Globalization;
using System.Text.RegularExpressions;
using HistoryEngine.Biography.Evidence;
using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.World;
using Xunit;
using Xunit.Abstractions;

namespace HistoryEngine.Tests;

/// <summary>
/// What a written life must be true of: it tells nothing nobody knew, nothing later than itself,
/// and it says what its writer had to go on (#238).
/// </summary>
/// <remarks>
/// The panel is run once and only read. The one test that hides plots puts them back.
/// </remarks>
public sealed class WrittenLivesTests
{
    private static readonly ulong[] Panel = { 2, 7, 11, 42, 99 };

    private static readonly Lazy<WorldState[]> Worlds = new(
        () => Panel.Select(seed => HistoryRun.Execute(TestWorlds.Standard(seed)).World).ToArray());

    private readonly ITestOutputHelper _out;

    public WrittenLivesTests(ITestOutputHelper output) => _out = output;

    private static IEnumerable<(WorldState World, Artifact Book, TomeContents Life)> Lives() =>
        Worlds.Value.SelectMany(world => world.Artifacts
            .Where(book => book.TomeContents?.Kind == TomeContentKind.Biography)
            .Select(book => (world, book, book.TomeContents!)));

    private static string Text(TomeContents life) =>
        string.Join("\n", life.Sections.Select(section => section.Text));

    // -----------------------------------------------------------------------
    // The five seeds
    // -----------------------------------------------------------------------

    [Fact]
    public void NoLifeTellsOfAnythingLaterThanItself()
    {
        foreach ((WorldState world, Artifact book, TomeContents life) in Lives())
        {
            foreach (Match number in Regex.Matches(Text(life), @"\b\d+\b"))
            {
                Assert.True(
                    int.Parse(number.Value, CultureInfo.InvariantCulture) <= book.CreatedYear,
                    $"{book.Name}, of {book.CreatedYear}, gives the number {number.Value}.");
            }

            foreach (EntityId id in life.Sections.SelectMany(section => section.References))
            {
                Assert.True(
                    BeganIn(world, id) <= book.CreatedYear,
                    $"{book.Name}, of {book.CreatedYear}, names {world.NameOf(id)}.");
            }
        }
    }

    private static int BeganIn(WorldState world, EntityId id) => id.Kind switch
    {
        EntityKind.Figure => world.Figures[id].BirthYear,
        EntityKind.Settlement => world.Settlements[id].FoundedYear,
        EntityKind.Civilization => world.Civilizations[id].FoundedYear,
        EntityKind.Dynasty => world.Dynasties[id].FoundedYear,
        EntityKind.Religion => world.Religions[id].FoundedYear,
        EntityKind.War => world.Wars[id].StartYear,
        EntityKind.Battle => world.Battles[id].Year,
        EntityKind.Artifact => world.Artifacts[id].CreatedYear,
        EntityKind.HolySite => world.HolySites[id].FoundedYear,
        _ => int.MinValue,
    };

    /// <summary>
    /// A plot that never came out leaves no mark on a book: the account is the same, word for word,
    /// as in a world where nobody ever plotted.
    /// </summary>
    [Fact]
    public void ASecretPlotLeavesNoMarkOnALife()
    {
        int compared = 0;
        foreach (WorldState world in Worlds.Value)
        {
            Settlement town = world.Settlements.First(item => item.IsActive);
            foreach (Figure figure in world.Figures
                .Where(item => item.Plots.Exists(plot => !plot.WasKnown))
                .Take(40)
                .ToList())
            {
                string with = Written(world, town, figure);
                List<FigurePlot> all = figure.Plots.ToList();
                figure.Plots.RemoveAll(plot => !plot.WasKnown);
                string without = Written(world, town, figure);
                figure.Plots.Clear();
                figure.Plots.AddRange(all);

                Assert.Equal(without, with);
                compared++;
            }
        }

        _out.WriteLine($"{compared} lives with a secret plot in them");
        Assert.True(compared > 0, "No secret plot in the panel to hide.");

        static string Written(WorldState world, Settlement town, Figure figure) => Text(WrittenLives.Compose(
            world, town, figure, world.EndYear, new Pcg32(1), 1.0, new BookHands(figure, null)));
    }

    /// <summary>In the books as they stand, a plot is told of only once it was public.</summary>
    [Fact]
    public void EveryPlotInABookHadComeOutByThen()
    {
        foreach ((WorldState world, Artifact book, TomeContents life) in Lives())
        {
            foreach (string sentence in Text(life).Split(". "))
            {
                if (!Regex.IsMatch(sentence, @"\bplot\b|moved against|came through an attempt|named in the death"))
                {
                    continue;
                }

                Assert.Contains(world.Chronicle.Events, entry =>
                    entry.Year <= book.CreatedYear
                    && entry.Kind is EventKind.ConspiracyExposed or EventKind.ConspiracyAttempted
                        or EventKind.FigureDied
                    && entry.References().Contains(life.SubjectId));
            }
        }
    }

    [Fact]
    public void LivesNameMoreThanTheyUsedToAndSayWhereTheyComeFrom()
    {
        var lives = Lives().Select(item => item.Life).ToList();
        double references = lives.Average(life => life.Sections.Sum(section => section.References.Count));
        foreach (IGrouping<LifeBasis?, TomeContents> basis in lives.GroupBy(life => life.Basis))
        {
            _out.WriteLine($"{basis.Key}: {basis.Count()}");
        }

        _out.WriteLine($"{lives.Count} lives, {references:F1} references each");

        // The lives of schema 70 named 11 to 13.
        Assert.True(references > 13, $"{references:F1} references a life");
        Assert.All(lives, life => Assert.NotNull(life.Basis));
        Assert.All(lives, life => Assert.Equal("How this is known", life.Sections[^1].Heading));

        // A life from the record is one in seventy, too few for five worlds to be sure of holding one:
        // WhatTheWriterHadToGoOnDecidesTheAccount writes one on purpose.
        Assert.Contains(lives, life => life.Basis == LifeBasis.Witness);
        Assert.Contains(lives, life => life.Basis == LifeBasis.Hearsay);
    }

    [Fact]
    public void OnlyAnAccountOfAPersonAWarOrYearsHasABasis()
    {
        foreach (Artifact book in Worlds.Value.SelectMany(world => world.Artifacts))
        {
            if (book.TomeContents is { } contents
                && contents.Kind is not (TomeContentKind.Biography or TomeContentKind.Campaign
                    or TomeContentKind.Itinerary or TomeContentKind.Annals or TomeContentKind.RealmChronicle))
            {
                Assert.Null(contents.Basis);
                Assert.Empty(contents.Slips);
            }
        }
    }

    // -----------------------------------------------------------------------
    // Small cases
    // -----------------------------------------------------------------------

    /// <summary>One person, three writers: the one who knew them, the one with a book, and neither.</summary>
    [Fact]
    public void WhatTheWriterHadToGoOnDecidesTheAccount()
    {
        WorldState world = HistoryRun.Execute(TestWorlds.Small()).World;
        int year = world.EndYear;
        Settlement town = world.Settlements.First(item => item.IsActive);
        Figure tobbin = Add(world, "Tobbin", 5);
        Figure marrow = Add(world, "Marrow", 8);
        Figure quell = Add(world, "Quell", 30);
        marrow.Bonds.Add(new FigureBond(tobbin.Id, 25, EventKind.FigureMarried, tobbin.Id, town.Id)
        {
            Kinds = BondKind.Friend,
        });

        TomeContents hearsay = Life(quell);
        Assert.Equal(LifeBasis.Hearsay, hearsay.Basis);
        Assert.Contains("No book kept at " + town.Name + " named him", Text(hearsay), StringComparison.Ordinal);

        TomeContents witness = Life(marrow);
        Assert.Equal(LifeBasis.Witness, witness.Basis);
        Assert.Contains("was his friend and wrote from memory", Text(witness), StringComparison.Ordinal);

        // A life that was itself hearsay teaches the next writer nothing.
        Artifact old = Keep("the Dunmere Leaves", hearsay);
        Assert.Equal(LifeBasis.Hearsay, Life(quell).Basis);

        Artifact kept = Keep("the Book of Pellam", witness);
        TomeContents record = Life(quell);
        Assert.Equal(LifeBasis.Record, record.Basis);
        Assert.Contains("the Book of Pellam", Text(record), StringComparison.Ordinal);
        Assert.Contains(kept.Id, record.Sections[^1].References);
        Assert.DoesNotContain(old.Id, record.Sections[^1].References);

        TomeContents Life(Figure writer) => WrittenLives.Compose(
            world, town, tobbin, year, new Pcg32(3), 0.5, new BookHands(writer, null));

        Artifact Keep(string name, TomeContents contents)
        {
            var book = new Artifact(world.Artifacts.NextId, name, ArtifactKind.Tome, town.Id, year)
            {
                TomeContents = contents,
            };
            world.Artifacts.Add(book);
            return book;
        }
    }

    [Fact]
    public void APlotIsKnownFromTheYearItCameOut()
    {
        WorldState world = HistoryRun.Execute(TestWorlds.Small()).World;
        Figure corrin = Add(world, "Corrin", 5);
        Figure pellam = Add(world, "Pellam", 5);
        var plot = new FigurePlot(
            0, corrin.Id, pellam.Id, EntityId.None, PlotObjective.Assassinate, 30,
            PlotCause.QuarrelBeyondReach, EventKind.FigureDied, EntityId.None, EntityId.None, 3);

        Assert.False(PublicRecord.Of(world, corrin, world.EndYear).Knows(plot));

        plot.PublicYear = 40;
        Assert.False(PublicRecord.Of(world, corrin, 39).Knows(plot));
        Assert.True(PublicRecord.Of(world, corrin, 40).Knows(plot));
    }

    [Fact]
    public void AWitnessErrsLessThanAScribeAndAScribeLessThanTheStreet()
    {
        int[] wrong = Enum.GetValues<LifeBasis>()
            .Select(basis => Enumerable.Range(0, 4000)
                .Count(i => WrittenLives.Errs(new Pcg32((ulong)i), basis, 0.5, 60)))
            .ToArray();
        _out.WriteLine(string.Join(", ", wrong));

        Assert.True(wrong[0] < wrong[1] && wrong[1] < wrong[2], string.Join(", ", wrong));
    }

    private static Figure Add(WorldState world, string name, int born)
    {
        var figure = new Figure(
            world.Figures.NextId, world.Civilizations.First().Id, world.Cultures.First().Id, name, Sex.Male, born);
        world.Figures.Add(figure);
        return figure;
    }
}
