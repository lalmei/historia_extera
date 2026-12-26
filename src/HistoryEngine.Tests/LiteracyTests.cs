using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.World;
using Xunit;
using Xunit.Abstractions;

namespace HistoryEngine.Tests;

/// <summary>The share of a town that could read: what it may be, and what a sack does to it (#237).</summary>
public sealed class LiteracyTests
{
    private static readonly ulong[] Panel = { 2, 7, 11, 42, 99 };

    private static readonly Lazy<WorldState[]> Worlds = new(
        () => Panel.AsParallel().AsOrdered()
            .Select(seed => HistoryRun.Execute(TestWorlds.Standard(seed)).World).ToArray());

    private readonly ITestOutputHelper _out;

    public LiteracyTests(ITestOutputHelper output) => _out = output;

    private static SeriesLog.Series? Curve(WorldState world, EntityId town) =>
        world.Series.All.FirstOrDefault(one => one.Entity == town && one.Measure.Name == "literacy");

    [Fact]
    public void EveryTownHasAShareThatNeverLeavesItsBounds()
    {
        foreach (WorldState world in Worlds.Value)
        {
            foreach (Settlement town in world.Settlements)
            {
                if (town.IsActive) Assert.NotNull(town.Literacy);
                if (Curve(world, town.Id) is not { } curve) continue;

                Assert.All(curve.Values, share => Assert.InRange(share, 0.0, 0.5));
            }
        }
    }

    /// <summary>Taught to children and lost with the old, so nothing but a sack moves it quickly.</summary>
    [Fact]
    public void ItMovesSlowlyExceptWhenATownIsSacked()
    {
        int sacks = 0;
        foreach (WorldState world in Worlds.Value)
        {
            foreach (Settlement town in world.Settlements)
            {
                if (Curve(world, town.Id) is not { } curve) continue;

                var sacked = world.Chronicle.Events
                    .Where(one => one.Kind == Events.EventKind.SettlementSacked && one.Subject == town.Id)
                    .Select(one => one.Year).ToHashSet();
                foreach (int year in sacked)
                {
                    // A town taken after the year was read shows it, in its people as in its readers, the
                    // year after.
                    int at = year - curve.FromYear;
                    if (at < 1 || at + 1 >= curve.Values.Count) continue;

                    sacks++;
                    Assert.True(
                        curve.Values[at + 1] < curve.Values[at - 1] * 0.9,
                        $"{town.Name} lost few readers to the sack of {year}");
                }

                for (int i = 1; i < curve.Values.Count; i++)
                {
                    int year = curve.FromYear + i;
                    if (sacked.Contains(year) || sacked.Contains(year - 1)) continue;

                    Assert.InRange(Math.Abs(curve.Values[i] - curve.Values[i - 1]), 0.0, 0.012);
                }
            }
        }

        Assert.True(sacks >= 10, $"Only {sacks} sacks; the sample cannot say what one does.");
    }

    /// <summary>More readers must follow from what a town has, not merely from its being large.</summary>
    [Fact]
    public void TownsWithBooksReadMoreThanOthersOfTheirSize()
    {
        var with = new List<double>();
        var without = new List<double>();
        foreach (WorldState world in Worlds.Value)
        {
            foreach (Settlement town in world.Settlements)
            {
                if (!town.IsActive || town.Tier != SettlementTier.Town) continue;

                bool keeps = world.Artifacts.Any(one => one.TomeContents is { } book
                    && ((one.IsExtant && one.HolderId == town.Id)
                        || book.Copies.Any(copy => copy.IsExtant && copy.SettlementId == town.Id)));
                (keeps ? with : without).Add(town.Literacy!.Value);
            }
        }

        _out.WriteLine($"with books {with.Count}: {with.Average():F3}; without {without.Count}: {without.Average():F3}");
        Assert.True(with.Average() > without.Average());
    }

    /// <summary>The ceilings the design accepted: 196 books, and 320 copies, over the five worlds.</summary>
    [Fact]
    public void BooksAndCopiesStayUnderTheirCeilings()
    {
        TomeContents[] books = Worlds.Value
            .SelectMany(world => world.Artifacts).Select(one => one.TomeContents).OfType<TomeContents>().ToArray();
        int copies = books.Sum(book => book.Copies.Count);

        _out.WriteLine($"{books.Length} books, {copies} copies");
        Assert.InRange(books.Length, 1, 196);
        Assert.InRange(copies, 1, 320);
    }
}
