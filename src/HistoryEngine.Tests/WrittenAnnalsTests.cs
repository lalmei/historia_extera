using System.Globalization;
using System.Text.RegularExpressions;
using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.World;
using Xunit;

namespace HistoryEngine.Tests;

/// <summary>
/// What annals and a realm chronicle must be true of: they cover their whole period with few facts, say how those
/// are known, hold nothing later than themselves, and what they have wrong has a cause (#425).
/// </summary>
public sealed class WrittenAnnalsTests
{
    private static readonly ulong[] Panel = { 2, 7, 11, 42, 99 };

    /// <summary>Five centuries: in three, too few towns and realms end for a book to tell of one of each.</summary>
    private static readonly Lazy<WorldState[]> Worlds = new(
        () => Panel.AsParallel().AsOrdered().Select(seed => HistoryRun.Execute(TestWorlds.Standard(seed) with { Years = 500 }).World).ToArray());

    private static readonly Regex Entry = new(@"(?:^| )(\d+): ", RegexOptions.CultureInvariant);

    private static readonly Regex Dates = new(@"\bin (\d+)\b(?! towns)", RegexOptions.CultureInvariant);

    private static IEnumerable<(WorldState World, Artifact Book, TomeContents Contents)> Books() =>
        Worlds.Value.SelectMany(world => world.Artifacts
            .Where(book => book.TomeContents?.Kind is TomeContentKind.Annals or TomeContentKind.RealmChronicle)
            .Select(book => (world, book, book.TomeContents!)));

    private static bool Tells(TomeSection section) =>
        section.Heading == "Selected entries" || section.Heading.StartsWith("Continuation", StringComparison.Ordinal);

    [Fact]
    public void ABookOfYearsSaysHowItIsKnownAndNothingLaterThanItself()
    {
        var books = Books().ToList();
        Assert.Contains(books, item => item.Contents.Kind == TomeContentKind.Annals);
        Assert.Contains(books, item => item.Contents.Kind == TomeContentKind.RealmChronicle);

        foreach ((_, Artifact book, TomeContents contents) in books)
        {
            Assert.NotNull(contents.Basis);
            Assert.Single(contents.Sections, section => section.Heading == "How this is known");
            int before = 0;
            foreach (TomeSection section in contents.Sections.Where(Tells))
            {
                int[] years = Entry.Matches(section.Text).Select(Year).ToArray();
                Assert.Equal(years.OrderBy(year => year), years);
                Assert.True(years.Length <= 10, $"{book.Name}: {years.Length} entries.");
                foreach (int year in years.Concat(Dates.Matches(section.Text).Select(Year)))
                {
                    Assert.InRange(year, before, section.Year);
                }

                before = section.Year;
            }
        }

        static int Year(Match match) => int.Parse(match.Groups[1].Value, CultureInfo.InvariantCulture);
    }

    /// <summary>What a passage could have told is written down with it (#209).</summary>
    [Fact]
    public void APassageKnowsWhatItTellsAndWhatItLeavesOut()
    {
        int told = 0, left = 0, later = 0;
        var ends = new HashSet<TomeEntryKind>();
        foreach ((WorldState world, Artifact book, TomeContents contents) in Books())
        {
            int since = 0;
            foreach (TomeSection section in contents.Sections)
            {
                Assert.Equal(Tells(section), section.Entries is not null);
                if (section.Entries is not { } entries) continue;

                Assert.Equal(entries.OrderBy(entry => entry.Year).Select(entry => entry.Year), entries.Select(entry => entry.Year));
                foreach (TomeEntry entry in entries)
                {
                    Assert.InRange(entry.Year, since + 1, section.Year);
                    if (entry.Told is not { } words)
                    {
                        left++;
                        continue;
                    }

                    told++;
                    string said = section.Text.Substring(words.From, words.Length);
                    Assert.True(char.IsUpper(said[0]) && said[^1] == '.', $"{book.Name}: {said}");
                    if (entry.Kind is TomeEntryKind.Abandoned or TomeEntryKind.Fallen) ends.Add(entry.Kind);
                }

                // Every dated line of the passage belongs to one of them.
                Assert.Equal(
                    Entry.Matches(section.Text).Select(match => match.Groups[1].Value),
                    entries.Where(entry => entry.Told is not null).Select(entry => entry.Told!.Year).Distinct().Order()
                        .Select(year => year.ToString(CultureInfo.InvariantCulture)));
                since = section.Year;
            }

            IReadOnlyList<TomeEntry> after = WrittenAnnals.After(world, contents, world.Now.Year);
            Assert.All(after, entry => Assert.True(entry.Year > since && entry.Told is null));
            later += after.Count;
        }

        Assert.True(told > 100 && left > 50 && later > 10, $"{told} told, {left} left out, {later} later.");
        Assert.Equal(new[] { TomeEntryKind.Abandoned, TomeEntryKind.Fallen }, ends.Order());
    }

    [Fact]
    public void EverySlipHasTheCauseOfItsWriterAndAWrongRulerIsNamed()
    {
        var slips = Books().SelectMany(item => item.Contents.Slips.Select(slip => (item.World, item.Contents, Slip: slip))).ToList();
        Assert.Contains(slips, item => item.Slip.Kind == TomeSlipKind.Person);
        Assert.Contains(slips, item => item.Slip.Cause == TomeSlipCause.Loyalty);

        foreach ((WorldState world, TomeContents contents, TomeSlip slip) in slips)
        {
            // Nobody writes the annals of a town for a court.
            if (contents.Kind == TomeContentKind.Annals) Assert.NotEqual(TomeSlipCause.Loyalty, slip.Cause);
            Assert.Equal(slip.Kind == TomeSlipKind.Person, slip.GivenToId is not null);
            if (slip.GivenToId is not { } named) continue;

            // Only somebody who was not there takes one ruler for another, and it is the one before or after.
            Assert.NotEqual(TomeSlipCause.Memory, slip.Cause);
            Assert.Contains(contents.Sections, section =>
                section.References.Contains(named)
                && section.Text.Contains(world.NameOf(named) + " ruled then.", StringComparison.Ordinal));
            Assert.Contains(world.Civilizations, realm =>
            {
                List<EntityId> line = Rulers(world, realm.Id);
                return line.Zip(line.Skip(1)).Any(pair => pair == (slip.AboutId, named) || pair == (named, slip.AboutId));
            });
        }
    }

    [Fact]
    public void AChronicleOfALongReignTellsTheWarAndNotTheBirths()
    {
        WorldState world = Worlds.Value.First(one => one.Wars.Any(war => war.EndYear is not null));
        War war = world.Wars.First(one => one.EndYear is not null);
        Civilization realm = world.Civilizations[war.AggressorId];
        Settlement town = world.Settlements.First(one => one.CivilizationId == realm.Id);
        int year = war.EndYear!.Value + 1;

        List<string> texts = Enumerable.Range(1, 40).Select(seed => string.Join(" ", WrittenAnnals.Realm(
                world, town, realm, year, new Pcg32((ulong)seed), 0.2, default)
            .Sections.Where(Tells).Select(section => section.Text))).ToList();

        Assert.All(texts, text => Assert.Contains("War broke out with", text, StringComparison.Ordinal));
        Assert.All(texts, text => Assert.DoesNotContain("was born", text, StringComparison.Ordinal));

        // The same war, begun by the enemy or by the realm: it depends on who tells it.
        Assert.Contains(texts, text => text.Contains(world.NameOf(war.DefenderId) + " that began it", StringComparison.Ordinal));
        Assert.Contains(texts, text => text.Contains(realm.Name + " that began it", StringComparison.Ordinal));
    }

    /// <summary>A town built where another was given up does not take over who that one had belonged to.</summary>
    [Fact]
    public void ATownOnTheGroundOfAnOlderOneNamesOnlyTheRulersOfItsOwnRealm()
    {
        int named = 0;
        foreach (WorldState world in Worlds.Value)
        {
            foreach (Settlement town in world.Settlements)
            {
                List<HistoryEvent> ceded = world.Chronicle.Events
                    .Where(entry => entry.Kind == EventKind.RegionCeded && entry.Subject == town.RegionId).ToList();
                bool passedOnLater = ceded.Exists(entry => entry.Year >= town.FoundedYear) || world.Chronicle.Events
                    .Any(entry => entry.Kind == EventKind.RevoltPrevailed && entry.Subject == town.Id);
                if (ceded.Count == 0 || passedOnLater) continue;

                List<EntityId> own = Rulers(world, town.FoundedBy);
                var others = world.Civilizations.Where(realm => realm.Id != town.FoundedBy)
                    .SelectMany(realm => Rulers(world, realm.Id)).Except(own).ToHashSet();
                TomeContents annals = WrittenAnnals.Town(
                    world, town, world.Civilizations[town.CivilizationId], town.AbandonedYear ?? world.Now.Year, new Pcg32(1), 1.0, default);
                foreach (EntityId id in annals.Sections.Where(Tells).SelectMany(section => section.References))
                {
                    Assert.False(others.Contains(id), $"{town.Name}, of {world.NameOf(town.FoundedBy)}, names {world.NameOf(id)}.");
                    if (own.Contains(id)) named++;
                }
            }
        }

        Assert.True(named > 0, "No such town names a ruler.");
    }

    private static List<EntityId> Rulers(WorldState world, EntityId realm)
    {
        var line = new List<EntityId>();
        foreach (HistoryEvent entry in world.Chronicle.Events)
        {
            if (entry.Kind != EventKind.RulerCrowned || entry.Object != realm) continue;
            if (line.Count == 0 || line[^1] != entry.Subject) line.Add(entry.Subject);
        }

        return line;
    }
}
