using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Serialization;
using HistoryEngine.World;
using Xunit;
using Xunit.Abstractions;

namespace HistoryEngine.Tests;

/// <summary>Careers in letters: how one rises, what a post needs, and how it is lost (#242).</summary>
public sealed class LettersTests
{
    private static readonly ulong[] Panel = { 2, 7, 11, 42, 99 };

    private static readonly Lazy<HistoryRun[]> Runs = new(
        () => Panel.AsParallel().AsOrdered()
            .Select(seed => HistoryRun.Execute(TestWorlds.Standard(seed))).ToArray());

    private static IEnumerable<WorldState> Worlds => Runs.Value.Select(run => run.World);

    private readonly ITestOutputHelper _out;

    public LettersTests(ITestOutputHelper output) => _out = output;

    // -----------------------------------------------------------------------
    // Over the panel
    // -----------------------------------------------------------------------

    [Fact]
    public void ACareerIsOneUnbrokenLineFromACopyist()
    {
        int careers = 0, peaked = 0, below = 0;
        foreach (WorldState world in Worlds)
        {
            foreach (Figure figure in world.Figures)
            {
                if (figure.Letters.Count == 0) continue;

                careers++;
                Assert.Equal(LettersRung.Copyist, figure.Letters[0].Rung);
                Assert.Null(figure.Letters[^1].ToYear);
                Assert.Null(figure.Letters[^1].Cause);
                for (int i = 1; i < figure.Letters.Count; i++)
                {
                    LettersStep before = figure.Letters[i - 1], step = figure.Letters[i];
                    Assert.Equal(before.ToYear, step.FromYear);

                    // Down only by losing a post, and then to a secretary.
                    Assert.Equal(before.Cause is not null, step.Rung < before.Rung);
                    if (before.Cause is not null) Assert.Equal(LettersRung.Secretary, step.Rung);
                    if (step.Rung == LettersRung.Rector) Assert.Equal(LettersRung.Master, before.Rung);
                }

                if (figure.Letters.Max(step => step.Rung) < LettersRung.Keeper) continue;
                peaked++;
                if (figure.LettersRung < figure.Letters.Max(step => step.Rung)) below++;
            }
        }

        _out.WriteLine($"{careers} careers, {peaked} reached a post, {below} of them ended below their peak");
        Assert.True(peaked > 20);
        Assert.True(below > 0);
    }

    [Fact]
    public void NoPostOutlivesItsHouseAndNoHouseHasMoreThanItsPlaces()
    {
        foreach (WorldState world in Worlds)
        {
            var posts = new List<(LettersStep Post, int To)>();
            foreach (Figure figure in world.Figures)
            {
                foreach (LettersStep step in figure.Letters)
                {
                    Assert.Equal(step.Rung >= LettersRung.Keeper, !step.HouseId.IsNone);
                    if (step.HouseId.IsNone) continue;

                    HouseOfLetters house = world.HousesOfLetters[step.HouseId];
                    int to = step.ToYear ?? figure.DeathYear ?? world.Year;
                    Assert.True(Letters.Places(house.Kind, step.Rung) > 0);
                    Assert.True(step.FromYear >= house.FoundedYear);
                    Assert.True(to <= (house.EndYear ?? world.Year), $"{figure.Name} outlasted {house.Name}");
                    posts.Add((step, to));
                }
            }

            foreach (var place in posts.GroupBy(one => (one.Post.HouseId, one.Post.Rung)))
            {
                int places = Letters.Places(world.HousesOfLetters[place.Key.HouseId].Kind, place.Key.Rung);
                foreach ((LettersStep post, _) in place)
                {
                    // Whoever leaves in a year may be followed in the same one.
                    Assert.True(place.Count(one => one.Post.FromYear <= post.FromYear
                        && (one.To > post.FromYear || one.Post == post)) <= places);
                }
            }
        }
    }

    [Fact]
    public void EveryPostGivenOrLostHasItsLineAndNoLowerRungHasOne()
    {
        foreach (WorldState world in Worlds)
        {
            LettersStep[] posts = world.Figures.SelectMany(figure => figure.Letters)
                .Where(step => !step.HouseId.IsNone).ToArray();
            Assert.Equal(posts.Length, world.Chronicle.Events.Count(entry => entry.Kind == EventKind.LettersPostGranted));
            Assert.Equal(
                posts.Count(post => post.Cause is not null),
                world.Chronicle.Events.Count(entry => entry.Kind == EventKind.LettersPostLost));
        }
    }

    [Fact]
    public void ABookKeepsWhatItsAuthorWasWhenItWasWritten()
    {
        int posts = 0;
        foreach (HistoryRun run in Runs.Value)
        {
            WorldState world = run.World;
            foreach (Artifact book in world.Artifacts)
            {
                if (book.TomeContents?.Author is not { } author) continue;

                Assert.Contains(world.Figures[book.CreatorId].Letters, step =>
                    step.Title == author.Title
                    && step.HouseId == author.HouseId
                    && step.FromYear <= book.CreatedYear
                    && (step.ToYear ?? int.MaxValue) >= book.CreatedYear);
                if (!author.HouseId.IsNone) posts++;
            }

            WorldExport export = run.ToExport();
            Assert.Equal(
                world.Artifacts.Count(book => book.TomeContents?.Author is not null),
                export.Artifacts.Count(book => book.TomeContents?.AuthorTitle is not null));
            foreach (ExportFigure figure in export.Figures)
            {
                if (figure.DeathYear is int death) Assert.All(figure.Letters, step => Assert.True(step.ToYear <= death));
            }
        }

        _out.WriteLine($"{posts} books by somebody with a post");
        Assert.True(posts > 0);
    }

    // -----------------------------------------------------------------------
    // In a small built world
    // -----------------------------------------------------------------------

    private static (WorldState World, Settlement Town, Figure Tobbin) Dunmere()
    {
        WorldState world = HistoryRun.Execute(TestWorlds.Small(7) with { Years = 0 }).World;
        Settlement town = world.Settlements.First(one => one.IsCapital);
        town.Tier = SettlementTier.Town;
        return (world, town, Scribe(world, town, "Tobbin"));
    }

    private static Figure Scribe(WorldState world, Settlement town, string name)
    {
        var figure = new Figure(
            world.Figures.NextId, town.CivilizationId, world.Civilizations[town.CivilizationId].CultureId,
            name, Sex.Female, -20)
        {
            ResidenceSettlementId = town.Id,
            Occupation = Occupation.Scribe,
        };
        world.Figures.Add(figure);
        return figure;
    }

    private static void Run(WorldState world, int from, int to)
    {
        for (int year = from; year <= to; year++) Letters.Tick(world, year);
    }

    private static HouseOfLetters Open(WorldState world, Settlement town, HouseOfLettersKind kind, int year) =>
        HousesOfLetters.Found(
            world, town, kind, world.Figures[world.Civilizations[town.CivilizationId].CurrentRulerId], year);

    [Fact]
    public void WithoutAHouseAScribeIsASecretaryAtMostAndNothingIsWritten()
    {
        (WorldState world, _, Figure tobbin) = Dunmere();
        int lines = world.Chronicle.Count;

        Run(world, 1, 40);

        Assert.Equal(new[] { LettersRung.Copyist, LettersRung.Secretary }, tobbin.Letters.Select(step => step.Rung));
        Assert.Equal(9, tobbin.CurrentLetters!.FromYear);
        Assert.Equal(lines, world.Chronicle.Count);
    }

    [Fact]
    public void AKeeperGoesWithTheirLibraryIntoTheUniversity()
    {
        (WorldState world, Settlement town, Figure tobbin) = Dunmere();
        HouseOfLetters library = Open(world, town, HouseOfLettersKind.Library, 1);
        Scribe(world, town, "Marrow");
        Run(world, 1, 45);

        Figure keeper = Assert.Single(world.Figures, one => one.LettersRung == LettersRung.Keeper);
        Assert.Equal(library.Id, keeper.CurrentLetters!.HouseId);

        HouseOfLetters university = Open(world, town, HouseOfLettersKind.University, 46);

        Assert.Equal(LettersRung.Master, keeper.LettersRung);
        Assert.Equal(university.Id, keeper.CurrentLetters!.HouseId);
        Assert.Null(keeper.Letters[^2].Cause);
        Assert.Contains(tobbin, world.Figures);
    }

    [Theory]
    [InlineData("house", "when it was destroyed")]
    [InlineData("town", "when its town was abandoned")]
    [InlineData("calling", "on leaving letters for another calling")]
    [InlineData("home", "on moving away")]
    public void APostEndsWithItsHouseOrItsHoldersLeaving(string what, string cause)
    {
        (WorldState world, Settlement town, Figure tobbin) = Dunmere();
        HouseOfLetters library = Open(world, town, HouseOfLettersKind.Library, 1);
        Run(world, 1, 45);
        Assert.Equal(LettersRung.Keeper, tobbin.LettersRung);
        string title = tobbin.CurrentLetters!.Title;

        switch (what)
        {
            case "house":
                library.End(46, HouseOfLettersEnd.Destroyed, "wildfire");
                Letters.Close(world, library, 46);
                break;
            case "town":
                Shelves.Abandon(world, library, 46, "abandoned with the town");
                break;
            case "calling":
                tobbin.Occupation = Occupation.Merchant;
                break;
            default:
                tobbin.ResidenceSettlementId = world.Settlements
                    .First(one => one.Id != town.Id && one.IsActive).Id;
                tobbin.CivilizationId = world.Settlements[tobbin.ResidenceSettlementId].CivilizationId;
                break;
        }

        Letters.Tick(world, 46);

        Assert.Equal(LettersRung.Secretary, tobbin.LettersRung);
        Assert.Equal(cause, tobbin.Letters[^2].Cause);
        Assert.Equal(46, tobbin.Letters[^2].ToYear);
        HistoryEvent line = Assert.Single(world.Chronicle.Events, entry => entry.Kind == EventKind.LettersPostLost);
        Assert.Equal($"Tobbin ceased to be {title} of the {library.Name} {cause}.", world.Narrate(line));
    }

    [Fact]
    public void AMasterNeedsABookAndARectorNeedsMoreThanOne()
    {
        (WorldState world, Settlement town, Figure tobbin) = Dunmere();
        Open(world, town, HouseOfLettersKind.University, 1);
        Run(world, 1, 30);
        Assert.Equal(LettersRung.Secretary, tobbin.LettersRung);

        Write(world, town, tobbin);
        Run(world, 31, 60);
        Assert.Equal(LettersRung.Master, tobbin.LettersRung);

        Write(world, town, tobbin);
        Run(world, 61, 75);
        Assert.Equal(LettersRung.Rector, tobbin.LettersRung);
        Assert.Equal(LettersRung.Rector, Letters.Of(world, tobbin.Id)!.Rung);
    }

    private static void Write(WorldState world, Settlement town, Figure author) =>
        world.Artifacts.Add(new Artifact(
            world.Artifacts.NextId, "Codex of Quell", ArtifactKind.Tome, town.Id, 1)
        {
            CreatorId = author.Id,
            TomeContents = new TomeContents(
                TomeContentKind.Biography, author.Id, EntityId.None, Array.Empty<TomeSection>(), 1),
        });

    [Fact]
    public void EveryFormOfGovernmentHasItsOwnWords()
    {
        foreach (GovernmentForm form in Enum.GetValues<GovernmentForm>())
        {
            Culture? culture = Worlds.SelectMany(world => world.Cultures)
                .FirstOrDefault(one => one.Government == form && one.Titles is null);
            if (culture is null) continue;

            string[] words = Enum.GetValues<LettersRung>().Where(rung => rung != LettersRung.None)
                .Select(rung => culture.LettersTitle(rung)).ToArray();
            Assert.Equal(5, words.Distinct().Count());
            Assert.Equal("Armarian", culture.LettersTitle(LettersRung.Keeper, monastic: true));
        }
    }

    [Fact]
    public void APeopleMayNameItsOwnKeepers()
    {
        var titles = new CultureTitles { LibraryKeeper = "Ink-warden", Rector = "First Reader" };
        Assert.Equal("Ink-warden", titles.For(LettersRung.Keeper));
        Assert.Equal("First Reader", titles.For(LettersRung.Rector));
        Assert.Null(titles.For(LettersRung.Copyist));
    }
}
