using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Serialization;
using HistoryEngine.Systems;
using HistoryEngine.World;
using Xunit;

namespace HistoryEngine.Tests;

/// <summary>Food and goods that travel, with <c>--with moved-goods</c> (#430).</summary>
public sealed class SupplyTests
{
    private const int Food = (int)Good.Grain;

    private static readonly Lazy<HistoryRun> Shared = new(() => Run(42, 400));

    private static HistoryRun Run(ulong seed, int years, WorldFeatures features = WorldFeatures.MovedGoods) =>
        HistoryRun.Execute(new WorldConfig { Seed = seed, Years = years, MapRasterResolution = 32, Features = features });

    private static WorldState World => Shared.Value.World;

    private static Supply State => World.Features.Supply!;

    private static void Settle(WorldState world) => world.Features.Supply!.Settle(
        world, world.Year, TradeRoutes.TrafficBySettlement(world), Hinterland.Survey(world), RouteNeighbours.Survey(world));

    [Fact]
    public void WhatArrivesAndWhatIsLostIsWhatWasSentEveryYear()
    {
        Assert.Equal(400, State.Years.Count);
        Assert.Contains(State.Years, one => one.Sent > 1000.0);
        Assert.All(State.Years, one =>
        {
            Assert.InRange(one.Arrived, one.Sent * 0.6, one.Sent);
            Assert.True(one.Sent <= one.Made);
            Assert.True(one.Levied <= one.Sent);
        });

        for (int good = 0; good < Markets.Goods; good++)
        {
            Shipment[] loads = State.Last.Where(one => (int)one.Good == good).ToArray();
            Assert.Equal(State.Towns.Values.Sum(one => one.Sent[good]), loads.Sum(one => one.Sent), 3);
            Assert.Equal(State.Towns.Values.Sum(one => one.Got[good]), loads.Sum(one => one.Arrived), 3);
        }
    }

    [Fact]
    public void NobodySendsMoreThanItCanSpareUnlessItsRealmTakesIt()
    {
        foreach ((EntityId id, TownSupply one) in State.Towns)
        {
            for (int good = 0; good < Markets.Goods; good++)
            {
                double free = one.Sent[good] - (good == Food ? one.Levied : 0.0);
                Assert.True(free <= Math.Max(0.0, one.Made[good] - one.Need[good]) + 0.001, $"{id} {(Good)good}");
                Assert.False(free > 0.001 && one.Got[good] > 0.0, $"{id} buys and sells {(Good)good}");
            }

            Assert.True(one.Levied <= (one.Made[Food] * 0.1) + 0.001);
        }

        Assert.All(State.Last.Where(one => one.Levied), one =>
        {
            Civilization realm = World.Civilizations[World.Settlements[one.ToId].CivilizationId];
            Assert.Equal(realm.CapitalId, one.ToId);
            Assert.Equal(realm.Id, World.Settlements[one.FromId].CivilizationId);
        });
    }

    [Fact]
    public void ARoadThatClosesIsFeltAtBothItsEnds()
    {
        HistoryRun run = Run(42, 400);
        WorldState world = run.World;
        Settle(world);
        Supply supply = world.Features.Supply!;
        EntityId fed = supply.Towns.Where(pair => pair.Value.Got[Food] > 0.0).MaxBy(pair => pair.Value.Got[Food]).Key;
        double got = supply.Towns[fed].Got[Food];
        double sent = supply.Last.Where(one => one.ToId == fed && one.Good == Good.Grain).Sum(one => one.Sent);
        EntityId[] givers = supply.Last.Where(one => one.ToId == fed && one.Good == Good.Grain).Select(one => one.FromId).ToArray();
        double made = givers.Sum(id => supply.Towns[id].Sent[Food]);

        foreach (TradeRoute route in TradeRoutes.From(world, fed).ToList()) route.EndedYear = world.Year;
        Settle(world);
        Assert.True(got > 100.0 && sent > got);
        Assert.Equal(0.0, supply.Towns[fed].Got[Food]);
        Assert.True(givers.Sum(id => supply.Towns[id].Sent[Food]) < made);

        // Its limit falls by what no longer comes.
        SettlementSupport after = supply.Apply(world.Settlements[fed], new SettlementSupport(0.0, 1000.0, 5000.0, 1.0, 0.0));
        Assert.Equal(0.0, after.FromTrade);
    }

    [Fact]
    public void TheExportSaysWhereTheFoodOfATownComesFrom()
    {
        ExportSupply made = Shared.Value.ToExport().Features!.Supply!;
        Assert.Contains(made.Moved, one => one.Good == Good.Grain && one.Arrived <= one.Sent);
        Assert.All(made.Towns.Where(one => one.Made is not null), one => Assert.Equal(Markets.Goods, one.Made!.Count));
        Assert.Equal(World.EndYear, made.Years[^1].Year);
        Assert.Equal(
            World.Chronicle.Events.Count(one => one.Kind == EventKind.FedByRoads), State.Towns.Values.Count(one => one.FedByRoads is not null));
        Assert.Null(Run(42, 5, WorldFeatures.None).ToExport().Features);
    }

    [Fact]
    public void WithHardSeasonsStoresGoToWhoeverStarves()
    {
        Supply supply = Run(42, 400, WorldFeatures.MovedGoods | WorldFeatures.HardSeasons).World.Features.Supply!;
        Assert.True(supply.Relieved > 0);
        Assert.InRange(supply.StoresArrived, 1.0, supply.StoresSent);
        Assert.Equal(0, State.Relieved);
    }

    [Fact]
    public void AHistoryPutDownAndTakenUpAgainIsTheSame()
    {
        const WorldFeatures both = WorldFeatures.MovedGoods | WorldFeatures.HardSeasons;
        string folder = Directory.CreateTempSubdirectory("historia-supply-").FullName;
        try
        {
            string path = Path.Combine(folder, "world.json.gz");
            HistoryRun first = Run(42, 130, both);
            WorldFile.Write(path, first.ToStreamedExport());
            first.SaveState(path);
            Assert.Equal(WorldExporter.ToJson(Run(42, 200, both).ToExport()), WorldExporter.ToJson(HistoryRun.Continue(path, 200).ToExport()));
        }
        finally
        {
            Directory.Delete(folder, recursive: true);
        }
    }
}
