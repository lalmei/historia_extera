using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Serialization;
using HistoryEngine.World;
using Xunit;

namespace HistoryEngine.Tests;

/// <summary>Prices that follow what the engine already knows, and coin that loses its worth.</summary>
public sealed class MarketTests
{
    private static readonly HistoryRun[] Runs = new ulong[] { 11, 42 }.Select(seed => Run(seed)).ToArray();

    private static HistoryRun Run(ulong seed, WorldFeatures features = WorldFeatures.Markets, int years = 300) =>
        HistoryRun.Execute(new WorldConfig
        {
            Seed = seed, Years = years, InitialCivilizations = 8, MapRasterResolution = 32, Features = features,
        });

    [Fact]
    public void WithoutTheFeatureNothingAnswersOtherwise()
    {
        WorldState world = Run(7, WorldFeatures.None, 60).World;
        Settlement town = world.Settlements.First();

        Assert.Null(world.Features.Markets);
        Assert.Equal(0.0, Markets.Want(world, town));
        Assert.Equal(1.0, Markets.Worth(world, town, town));
        Assert.Equal(0.0, Markets.Emptiness(world, town.CivilizationId));
    }

    [Fact]
    public void EveryRealmHasAPriceForEveryGoodAndYear()
    {
        foreach (HistoryRun run in Runs)
        {
            ExportMarkets markets = run.ToExport().Features!.Markets!;
            Assert.NotEmpty(markets.Realms);
            Assert.NotEmpty(markets.Towns);
            Assert.All(markets.Realms, realm =>
            {
                Assert.Equal(markets.Goods.Count, realm.Prices.Count);
                Assert.All(realm.Prices, prices => Assert.Equal(realm.Prices[0].Count, prices.Count));
                Assert.All(realm.Prices.SelectMany(prices => prices), price => Assert.InRange(price, 30, 700));
            });
            Assert.All(markets.Towns, town =>
            {
                Assert.All(town.Prices, prices => Assert.Equal(town.Years.Count, prices.Count));
                Assert.All(town.Years.Skip(1), year => Assert.Equal(0, year % Markets.TownStep));
            });
        }
    }

    [Fact]
    public void BreadIsDearerAfterABadHarvest()
    {
        double bad = 0, good = 0;
        int bads = 0, goods = 0;
        foreach (HistoryRun run in Runs)
        {
            foreach (ExportRealmMarket realm in run.ToExport().Features!.Markets!.Realms)
            {
                Civilization people = run.World.Civilizations[realm.RealmId];
                if (people.CapitalId.IsNone) continue;
                Region seat = run.World.Regions[run.World.Settlements[people.CapitalId].RegionId];
                for (int i = 0; i < realm.Prices[0].Count; i++)
                {
                    double harvest = run.World.Harvest.QualityAt(seat, realm.FromYear + i);
                    if (harvest < 0.35) { bad += realm.Prices[0][i]; bads++; }
                    if (harvest > 0.65) { good += realm.Prices[0][i]; goods++; }
                }
            }
        }

        Assert.True(bads > 0 && goods > 0);
        Assert.True(bad / bads > 1.1 * good / goods, $"{bad / bads:F0} after bad years, {good / goods:F0} after good ones");
    }

    [Fact]
    public void ACoinIsDebasedAndALaterRulerMakesItGood()
    {
        int debased = 0, reformed = 0;
        foreach (RealmMarket market in Runs.SelectMany(run => run.World.Features.Markets!.Realms).Select(entry => entry.Value))
        {
            Assert.True(market.Coin.Count == 0 || market.CoinSince is not null);
            EntityId spoiler = EntityId.None;
            double silver = 1.0;
            foreach (CoinChange change in market.Coin)
            {
                Assert.InRange(change.Silver, 0.5, 1.0);
                if (change.Reform)
                {
                    reformed++;
                    Assert.True(silver < 1.0);
                    Assert.NotEqual(spoiler, change.RulerId);
                    Assert.Equal(1.0, change.Silver);
                }
                else
                {
                    debased++;
                    Assert.True(change.Silver < silver);
                    spoiler = change.RulerId;
                }

                silver = change.Silver;
            }
        }

        Assert.True(debased > 0, "no crown was ever hard pressed");
        Assert.True(reformed > 0, "no coin was ever made good again");
    }

    [Fact]
    public void DearYearsAreNews()
    {
        foreach (HistoryRun run in Runs)
        {
            int told = run.World.Chronicle.Events.Count(one => one.Kind == EventKind.DearYear);
            Assert.InRange(told, 0, run.World.Civilizations.Count * 4);
        }

        Assert.Contains(Runs, run => run.World.Chronicle.Events.Any(one => one.Kind == EventKind.DearYear));
    }

    [Fact]
    public void ItRepeatsItself() =>
        Assert.Equal(WorldExporter.Fingerprint(Runs[0].ToExport()), WorldExporter.Fingerprint(Run(11).ToExport()));
}
