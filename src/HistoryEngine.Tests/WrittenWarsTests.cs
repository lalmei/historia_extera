using System.Globalization;
using System.Text.RegularExpressions;
using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.World;
using Xunit;

namespace HistoryEngine.Tests;

/// <summary>
/// What an account of a war must be true of, and a life its own subject wrote: it says who tells it and how
/// they know, it holds nothing later than itself, and what it has wrong has a cause (#425).
/// </summary>
public sealed class WrittenWarsTests
{
    private static readonly ulong[] Panel = { 2, 7, 11, 42, 99 };

    private static readonly Lazy<WorldState[]> Worlds = new(
        () => Panel.Select(seed => HistoryRun.Execute(TestWorlds.Standard(seed)).World).ToArray());

    private static readonly Regex Dates = new(@"\b(?:in|In|between|and) (\d+)\b(?! of)", RegexOptions.CultureInvariant);

    private static IEnumerable<(WorldState World, Artifact Book, TomeContents Contents)> Books(TomeContentKind kind) =>
        Worlds.Value.SelectMany(world => world.Artifacts
            .Where(book => book.TomeContents?.Kind == kind)
            .Select(book => (world, book, book.TomeContents!)));

    private static string Text(TomeContents contents) =>
        string.Join("\n", contents.Sections.Select(section => section.Text));

    [Fact]
    public void AnAccountOfAWarSaysHowItIsKnownAndNothingLaterThanItself()
    {
        var accounts = Books(TomeContentKind.Campaign).ToList();
        Assert.NotEmpty(accounts);

        foreach ((WorldState world, Artifact book, TomeContents account) in accounts)
        {
            Assert.NotNull(account.Basis);
            Assert.Equal("How this is known", account.Sections[^1].Heading);
            foreach (Match date in Dates.Matches(Text(account)))
            {
                Assert.True(
                    int.Parse(date.Groups[1].Value, CultureInfo.InvariantCulture) <= book.CreatedYear,
                    $"{book.Name}, of {book.CreatedYear}, says '{date.Value}'.");
            }

            War war = world.Wars[account.ContextId];
            if (war.EndYear is null || war.EndYear > book.CreatedYear)
            {
                Assert.Contains("still unsettled", Text(account), StringComparison.Ordinal);
            }

            foreach (EntityId id in account.Sections.SelectMany(section => section.References))
            {
                if (id.Kind == EntityKind.Battle) Assert.True(world.Battles[id].Year <= book.CreatedYear);
                if (id.Kind == EntityKind.Artifact) Assert.True(world.Artifacts[id].CreatedYear <= book.CreatedYear);
            }
        }
    }

    [Fact]
    public void EverySlipIsAboutSomethingInTheBookAndFitsWhatTheWriterHad()
    {
        var books = Books(TomeContentKind.Campaign).Concat(Books(TomeContentKind.Biography)).ToList();
        Assert.Contains(books, item => item.Contents.Slips.Count > 0);

        foreach ((_, Artifact book, TomeContents contents) in books)
        {
            foreach (TomeSlip slip in contents.Slips)
            {
                Assert.False(slip.AboutId.IsNone);
                if (slip.Cause != TomeSlipCause.Loyalty)
                {
                    Assert.Equal(WrittenLives.CauseOf(contents.Basis!.Value), slip.Cause);
                }

                // A life from hearsay names no companions, so it leaves nobody out.
                if (slip.Kind == TomeSlipKind.Omission) Assert.NotEqual(LifeBasis.Hearsay, contents.Basis);

                // A number is wrong only where the book gives one.
                if (slip.Kind == TomeSlipKind.Number && slip.AboutId.Kind == EntityKind.Battle)
                {
                    Assert.Contains(slip.AboutId, contents.Sections.Single(section => section.Heading == "Recorded engagements").References);
                }

                // Somebody left out is the one thing a book is wrong about and does not name.
                // Of one person taken for another it names only the one it is about.
                if (slip.Kind is TomeSlipKind.Omission or TomeSlipKind.Year) continue;
                if (slip.Kind == TomeSlipKind.Person)
                {
                    Assert.Equal(contents.SubjectId, slip.GivenToId);
                    Assert.NotEqual(LifeBasis.Witness, contents.Basis);
                    continue;
                }

                Assert.True(
                    contents.Sections.Any(section => section.References.Contains(slip.AboutId)),
                    $"{book.Name}: {slip}");
            }
        }
    }

    [Fact]
    public void WhoeverWritesOfThemselvesSaysI()
    {
        var own = Books(TomeContentKind.Biography)
            .Where(item => item.Book.CreatorId == item.Contents.SubjectId)
            .ToList();
        Assert.NotEmpty(own);

        foreach ((_, _, TomeContents life) in own)
        {
            string text = Text(life);
            Assert.StartsWith("I, ", text, StringComparison.Ordinal);
            Assert.Contains("I wrote this myself, at ", text, StringComparison.Ordinal);
            Assert.DoesNotContain("alive when this was written", text, StringComparison.Ordinal);
            Assert.DoesNotMatch(@"(?:^|[.\n] ?)(?:He|She|His|Her) ", text);

            // A legend may be made from it by somebody else, who does not say "I".
            Assert.DoesNotMatch(@"\b(?:I|me|my)\b", life.Told?.Motive?.ToString() ?? string.Empty);
            Assert.DoesNotMatch(@"\b(?:I|me|my)\b", life.Told?.Turn?.ToString() ?? string.Empty);
        }
    }

    [Fact]
    public void ACommanderWritesOfTheirOwnWarAndAVeteranFromMemory()
    {
        (WorldState world, War war, Battle battle) = AWarWithTwoCommanders();
        Figure commander = world.Figures[battle.AttackerCommanderId];
        int year = battle.Year;

        TomeContents own = Compose(world, war, battle, commander.Id, battle.AttackerId, year, commander, 1);
        Assert.Equal(LifeBasis.Witness, own.Basis);
        Assert.Contains("I, " + commander.FullName + ", first took the field", Text(own), StringComparison.Ordinal);
        Assert.Contains("I wrote this myself", Text(own), StringComparison.Ordinal);

        var veteran = new Figure(
            world.Figures.NextId, battle.AttackerId, world.Cultures.First().Id, "Marrow", Sex.Male, year - 30);
        world.Figures.Add(veteran);
        TomeContents stranger = Compose(world, war, battle, commander.Id, battle.AttackerId, year, veteran, 1);
        Assert.NotEqual(LifeBasis.Witness, stranger.Basis);

        veteran.Campaigns.Add(new CampaignMemory(war.Id, battle.Id, battle.AttackerId, year, CampaignRole.Fought));
        TomeContents memory = Compose(world, war, battle, commander.Id, battle.AttackerId, year, veteran, 1);
        Assert.Equal(LifeBasis.Witness, memory.Basis);
        Assert.Contains("fought in this war and wrote from memory", Text(memory), StringComparison.Ordinal);
    }

    [Fact]
    public void TwoSidesOfOneWarDoNotAgreeOnWhoBeganIt()
    {
        (WorldState world, War war, Battle battle) = AWarWithTwoCommanders();
        string attackers = "It was " + world.NameOf(war.AggressorId) + " that began it.";
        string defenders = "It was " + world.NameOf(war.DefenderId) + " that began it.";
        bool attackerLed = war.IsAttacker(battle.AttackerId);
        EntityId attackingRealm = attackerLed ? battle.AttackerId : battle.DefenderId;
        EntityId attackingCommander = attackerLed ? battle.AttackerCommanderId : battle.DefenderCommanderId;
        EntityId defendingRealm = attackerLed ? battle.DefenderId : battle.AttackerId;
        EntityId defendingCommander = attackerLed ? battle.DefenderCommanderId : battle.AttackerCommanderId;

        int blamed = 0;
        for (ulong seed = 1; seed <= 40; seed++)
        {
            TomeContents theirs = Compose(
                world, war, battle, attackingCommander, attackingRealm, world.EndYear, null, seed);
            TomeContents ours = Compose(
                world, war, battle, defendingCommander, defendingRealm, world.EndYear, null, seed);

            Assert.Contains(attackers, Text(ours), StringComparison.Ordinal);
            Assert.DoesNotContain(ours.Slips, slip => slip.Kind == TomeSlipKind.Culprit);

            // The blame moves only with a cause, and the cause is always given.
            bool moved = Text(theirs).Contains(defenders, StringComparison.Ordinal);
            Assert.Equal(moved, theirs.Slips.Contains(new TomeSlip(TomeSlipKind.Culprit, TomeSlipCause.Loyalty, war.Id)));
            if (moved) blamed++;
        }

        Assert.InRange(blamed, 5, 35);
    }

    private static (WorldState World, War War, Battle Battle) AWarWithTwoCommanders()
    {
        // A world of its own: the tests below add people to it.
        WorldState world = HistoryRun.Execute(TestWorlds.Standard()).World;
        foreach (Battle battle in world.Battles)
        {
            War war = world.Wars[battle.WarId];
            if (world.Figures.Contains(battle.AttackerCommanderId)
                && world.Figures.Contains(battle.DefenderCommanderId)
                && world.Civilizations.Contains(war.AggressorId)
                && world.Civilizations.Contains(war.DefenderId)
                && world.Civilizations.Contains(battle.AttackerId)
                && world.Civilizations.Contains(battle.DefenderId))
            {
                return (world, war, battle);
            }
        }

        throw new InvalidOperationException("No battle in this world has two named commanders.");
    }

    private static TomeContents Compose(
        WorldState world, War war, Battle battle, EntityId commander, EntityId realm, int year, Figure? writer, ulong seed) =>
        WrittenWars.Compose(
            world,
            world.Settlements.First(item => item.IsActive),
            world.Civilizations[realm],
            world.Figures[commander],
            war,
            new[] { battle },
            year,
            new Pcg32(seed),
            0.5,
            new BookHands(writer, null));
}
