using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.World;
using Xunit;

namespace HistoryEngine.Tests;

/// <summary>
/// What a book of journeys must be true of: whoever took the roads says "I", a road taken often is told once, and
/// trouble is told. And what a life may take from somebody else (#425).
/// </summary>
public sealed class WrittenJourneysTests
{
    private static readonly ulong[] Panel = { 2, 7, 11, 42, 99 };

    private static readonly Lazy<WorldState[]> Worlds = new(
        () => Panel.AsParallel().AsOrdered().Select(seed => HistoryRun.Execute(TestWorlds.Standard(seed)).World).ToArray());

    private static List<(WorldState World, Artifact Book, TomeContents Contents)> Books(TomeContentKind kind) =>
        Worlds.Value.SelectMany(world => world.Artifacts
            .Where(book => book.TomeContents?.Kind == kind)
            .Select(book => (world, book, book.TomeContents!))).ToList();

    [Fact]
    public void ATravellerSaysIAndAnybodyElseDoesNot()
    {
        var books = Books(TomeContentKind.Itinerary);
        Assert.Contains(books, item => Own(item.Contents));
        Assert.Contains(books, item => !Own(item.Contents));

        foreach ((WorldState world, Artifact book, TomeContents contents) in books)
        {
            Figure traveller = world.Figures[contents.SubjectId];
            Assert.Equal("How this is known", contents.Sections[^1].Heading);
            Assert.NotNull(contents.Basis);
            bool theirs = book.CreatorId == traveller.Id || book.PatronId == traveller.Id;
            Assert.Equal(theirs, Own(contents));
            Assert.DoesNotMatch(Own(contents) ? @"\b(?:he|she) (?:went|came|made)\b" : @"\bI\b", contents.Sections[0].Text);
        }

        static bool Own(TomeContents contents) => contents.Sections[0].Text.Contains("the roads I, ", StringComparison.Ordinal);
    }

    [Fact]
    public void ARoadTakenOftenIsToldOnceAndTroubleEachTime()
    {
        WorldState world = Worlds.Value[0];
        Settlement[] towns = world.Settlements.Take(3).ToArray();
        var traveller = new Figure(
            world.Figures.NextId, towns[0].CivilizationId, world.Cultures.First().Id, "Marrow", Sex.Female, 260);
        for (int year = 280; year < 285; year++) Go(towns[1], JourneyKind.Trade, year, JourneyOutcome.Returned);
        Go(towns[2], JourneyKind.Pilgrimage, 283, JourneyOutcome.Waylaid);

        TomeContents book = WrittenJourneys.Compose(
            world, towns[0], traveller, traveller.Journeys, 290, new Pcg32(1), 0.5, new BookHands(traveller, traveller));

        string text = book.Sections[0].Text;
        string from = towns[0].Name;
        Assert.Contains($"Between 280 and 284 I went from {from} to {towns[1].Name} 5 times, on trade.", text, StringComparison.Ordinal);
        Assert.Contains($"In 283 I went from {from} to {towns[2].Name}, on pilgrimage.", text, StringComparison.Ordinal);
        Assert.Contains($"In 283 I came to grief on the way to {towns[2].Name}.", text, StringComparison.Ordinal);
        Assert.Contains("I wrote this myself", book.Sections[1].Text, StringComparison.Ordinal);
        Assert.Equal(LifeBasis.Witness, book.Basis);
        Assert.Empty(book.Slips);

        void Go(Settlement to, JourneyKind kind, int year, JourneyOutcome outcome) =>
            traveller.Journeys.Add(new Journey(kind, new Stamp(year, 10), towns[0].Id, to.Id, EntityId.None, 20, new Stamp(year, 30))
            {
                Outcome = outcome,
            });
    }

    [Fact]
    public void ALifeTakesADeedOnlyFromANeighbourOnTheThroneOrANamesake()
    {
        foreach ((WorldState world, _, TomeContents contents) in Books(TomeContentKind.Biography))
        {
            foreach (TomeSlip slip in contents.Slips.Where(slip => slip.Kind == TomeSlipKind.Person))
            {
                Figure real = world.Figures[slip.AboutId];
                Figure told = world.Figures[contents.SubjectId];
                Assert.Equal(told.Id, slip.GivenToId);
                Assert.NotEqual(LifeBasis.Witness, contents.Basis);
                Assert.True(
                    (real.Name == told.Name && real.CivilizationId == told.CivilizationId)
                    || world.Civilizations.Any(realm => Math.Abs(realm.RulerIds.IndexOf(real.Id) - realm.RulerIds.IndexOf(told.Id)) == 1),
                    $"{real} for {told}");
            }
        }
    }
}
