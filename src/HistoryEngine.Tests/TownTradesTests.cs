using HistoryEngine.Entities;
using HistoryEngine.Serialization;
using HistoryEngine.World;
using Xunit;

namespace HistoryEngine.Tests;

/// <summary>The trades a town's people live by: worked out, bounded by its size, and read by nothing.</summary>
public sealed class TownTradesTests
{
    /// <summary>A town with everything, at whatever size it is asked for.</summary>
    private static Crafts.Supply Plenty(SettlementTier tier) => new(
        Tier: tier, IsCapital: true, Ore: true, Fuel: Crafts.Fuel.Local, Stone: true, Timber: true, Wool: true, Hides: true,
        Grain: true, Clay: true, WaterPower: true, Shelter: true, Seagoing: true, SaltGround: true, Wealth: true,
        Connected: true, Goldwork: true, Sand: true, Glasswork: true, Shipwork: true, SaltReaches: true, Physick: true,
        Dyework: true, DyeReaches: true, Junction: true, Market: true, Bookwork: true, Library: true);

    private const TradeNeed Everything = (TradeNeed)(-1L);

    [Fact]
    public void NoPlaceHasMoreShopsThanItCanFeed()
    {
        foreach ((SettlementTier tier, int people) in new[]
        {
            (SettlementTier.Hamlet, 90), (SettlementTier.Village, 605), (SettlementTier.Town, 2_258), (SettlementTier.City, 9_000),
        })
        {
            int[] counts = TownTrades.Share(tier, people, Plenty(tier), Everything);
            int shops = TownTrades.All.Select((trade, i) => trade.OnTheLand ? 0 : counts[i]).Sum();
            int fields = TownTrades.All.Select((trade, i) => trade.OnTheLand ? counts[i] : 0).Sum();

            Assert.All(counts, count => Assert.True(count >= 0));
            Assert.InRange(shops, 1, Math.Max(1, (int)(people * Crafts.WorkshopShare)));
            Assert.InRange(fields, 1, people / 5);
        }
    }

    [Fact]
    public void ABiggerPlaceHasMoreTrades()
    {
        int Kinds(SettlementTier tier, int people) =>
            TownTrades.Share(tier, people, Plenty(tier), Everything).Count(count => count > 0);

        int hamlet = Kinds(SettlementTier.Hamlet, 90);
        int village = Kinds(SettlementTier.Village, 605);
        int town = Kinds(SettlementTier.Town, 2_258);
        int city = Kinds(SettlementTier.City, 9_000);
        Assert.True(hamlet < village && village < town && town < city, $"{hamlet}, {village}, {town}, {city}");
    }

    /// <summary>No baker without a miller, however small the place, and no trade the ground refuses.</summary>
    [Fact]
    public void ATradeStandsOnTheOnesItNeeds()
    {
        Dictionary<string, int> at = TownTrades.All.Select((trade, i) => (trade.Id, i)).ToDictionary(pair => pair.Id, pair => pair.i);
        Assert.Equal(TownTrades.All.Count, at.Count);

        foreach (SettlementTier tier in Enum.GetValues<SettlementTier>())
        {
            for (int people = 20; people <= 6_000; people += 97)
            {
                int[] counts = TownTrades.Share(tier, people, Plenty(tier), Everything);
                foreach (TownTrade trade in TownTrades.All)
                {
                    if (counts[at[trade.Id]] == 0) continue;
                    Assert.All(trade.Requires, needed => Assert.True(
                        counts[at[needed]] > 0, $"{tier} of {people}: {trade.Id} without {needed}"));
                }
            }
        }

        Crafts.Supply dry = Plenty(SettlementTier.City) with { Hides = false, Grain = false };
        int[] without = TownTrades.Share(SettlementTier.City, 9_000, dry, Everything & ~(TradeNeed.Hides | TradeNeed.Grain));
        foreach (string gone in new[] { "tanner", "saddler", "miller", "baker", "pastrycook" }) Assert.Equal(0, without[at[gone]]);
    }

    /// <summary>A mining town is one because of its mine, and a birth more does not empty the pit.</summary>
    [Theory]
    [InlineData("miner", TradeNeed.Fishery)]
    [InlineData("fisher", TradeNeed.Mine)]
    public void WhatAPlaceLivesByStaysItsMainTrade(string main, TradeNeed other)
    {
        TradeNeed offers = Everything & ~other;
        int at = TownTrades.All.Select((trade, i) => (trade.Id, i)).Single(pair => pair.Id == main).i;
        int[] Of(int people, IReadOnlyList<int>? before)
        {
            SettlementTier tier = SettlementTiers.ForPopulation(people);
            return TownTrades.Share(tier, people, Plenty(tier), offers, before);
        }

        int[]? before = null;
        for (int people = 100; people <= 6_000; people++)
        {
            int[] now = Of(people, before);
            Assert.True(now.Sum() * 5 <= people, $"{people} people, {now.Sum()} households");
            if (people < 4_000) Assert.Equal(now.Max(), now[at]);
            if (before is not null)
            {
                Assert.True(now[at] >= before[at] - 1, $"{people} people: {before[at]} to {now[at]}");
                if (before[at] >= 10) Assert.InRange(now[at], before[at] * 0.9, before[at] * 1.1);
            }

            before = now;
        }
    }

    /// <summary>A little under Hastings (52%) and Rye (42%) in 1565, and a mine holds fewer.</summary>
    [Theory]
    [InlineData(1_300, 0.40, 0.52)]
    [InlineData(2_468, 0.33, 0.42)]
    public void AFishingTownIsNearlyHalfFishers(int people, double least, double most)
    {
        double Part(string main, TradeNeed other)
        {
            SettlementTier tier = SettlementTiers.ForPopulation(people);
            int[] counts = TownTrades.Share(tier, people, Plenty(tier), Everything & ~other);
            return TownTrades.All.Select((trade, i) => trade.Id == main ? counts[i] : 0).Sum() * 5.0 / people;
        }

        double fishers = Part("fisher", TradeNeed.Mine);
        Assert.InRange(fishers, least, most);
        Assert.True(Part("miner", TradeNeed.Fishery) < fishers);
    }

    /// <summary>The other livings off the land follow the people too, and not the word for the place.</summary>
    [Fact]
    public void NobodyLeavesTheLandBecauseOfOneBirth()
    {
        const TradeNeed ordinary = Everything & ~(TradeNeed.Mine | TradeNeed.Fishery);
        int Fields(int people)
        {
            SettlementTier tier = SettlementTiers.ForPopulation(people);
            int[] counts = TownTrades.Share(tier, people, Plenty(tier), ordinary);
            return TownTrades.All.Select((trade, i) => trade.OnTheLand ? counts[i] : 0).Sum();
        }

        foreach (int edge in new[] { 180, 900, 4_000 }) Assert.InRange(Fields(edge) - Fields(edge - 1), -1, 1);
    }

    /// <summary>A trade that no world has is a word, not a trade.</summary>
    [Fact]
    public void EveryTradeIsSomewhereAndTheFileReadsAsItShould()
    {
        var missing = TownTrades.All.Select(trade => trade.Id).ToHashSet();
        int narrow = 0;
        int craftsmen = 0;

        foreach (ulong seed in new ulong[] { 3, 7, 11, 17, 42 })
        {
            WorldExport export = HistoryRun.Execute(TestWorlds.Standard(seed)).ToExport();
            foreach (ExportFigure figure in export.Figures)
            {
                if (figure.Craft != Craft.None) craftsmen++;
                if (figure.Specialty is not { } specialty) continue;
                narrow++;
                Assert.Contains(specialty, TownTrades.Within[figure.Craft]);
            }

            foreach (ExportSettlement town in export.Settlements)
            {
                foreach (TownTradeSpan span in town.Trades ?? Array.Empty<TownTradeSpan>())
                {
                    missing.Remove(span.Trade);

                    Assert.Equal(0, span.Steps.Count % 2);
                    int year = 0;
                    int count = 0;
                    for (int i = 0; i < span.Steps.Count; i += 2)
                    {
                        Assert.True(span.Steps[i] > year && span.Steps[i] >= town.FoundedYear, $"{span.Trade} in {town.Name}");
                        Assert.NotEqual(count, span.Steps[i + 1]);
                        (year, count) = (span.Steps[i], span.Steps[i + 1]);
                    }
                }

                // Known for its mine, and nobody in the pit?
                if (town.Specialization == SettlementSpecialization.Mining && town.AbandonedYear is null)
                {
                    Assert.Contains(town.Trades!, span => span.Trade == "miner" && span.Steps[^1] > 0);
                }
            }
        }

        Assert.InRange((double)narrow / craftsmen, 0.1, 0.6);
        Assert.True(missing.Count == 0, "No town in five worlds had: " + string.Join(", ", missing));
    }
}
