using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Serialization;
using HistoryEngine.Systems;
using HistoryEngine.Terrain;
using HistoryEngine.World;
using Xunit;

namespace HistoryEngine.Tests;

/// <summary>
/// That a world with real ways travels where it could, and that no other world notices.
/// </summary>
public sealed class WayTests
{
    private static WorldConfig WithWays(ulong seed) => TestWorlds.Standard(seed) with { RealWays = true };

    /// <summary>
    /// A way by land keeps off the water, and a way by sea keeps off the land and near the coast.
    /// </summary>
    [Theory]
    [InlineData(2UL, false)]
    [InlineData(7UL, true)]
    [InlineData(11UL, false)]
    [InlineData(42UL, true)]
    public void AWayKeepsToItsOwnElement(ulong seed, bool periodic)
    {
        WorldState world = HistoryRun.Execute(WithWays(seed) with { EastWestPeriodic = periodic }).World;
        Wayfinder finder = world.Wayfinder;
        int seen = 0;

        foreach (TradeRoute route in world.TradeRoutes)
        {
            Settlement a = world.Settlements[route.SettlementAId];
            Settlement b = world.Settlements[route.SettlementBId];

            foreach (RouteWay way in route.Ways)
            {
                seen++;
                Assert.True(way.Length >= world.Distance(a.X, a.Z, b.X, b.Z) - 0.001);

                if (way.Mode != TradeRouteMode.Coastal)
                {
                    int[] land = finder.ByLand(a, b, route.Mode)!;
                    bool lakeTown = finder.IsLake(land[0]) || finder.IsLake(land[^1]);
                    foreach (int cell in land.Skip(1).SkipLast(1))
                    {
                        Assert.False(finder.IsSea(cell), $"{route.Id} walks on the sea.");
                        Assert.True(lakeTown || !finder.IsLake(cell), $"{route.Id} walks on a lake.");
                    }

                    continue;
                }

                bool highSea = way.Kind == RouteWayKind.HighSea;
                int[] voyage = finder.BySea(a, b, highSea)!;

                // Land is touched only at the two ends, between each town and its landing.
                int first = Array.FindIndex(voyage, finder.IsSea);
                int last = Array.FindLastIndex(voyage, finder.IsSea);
                if (first < 0)
                {
                    // Two ports beside each other share a landing.
                    Assert.InRange(voyage.Length, 1, 7);
                    continue;
                }

                Assert.InRange(first, 0, 3);
                Assert.InRange(voyage.Length - 1 - last, 0, 3);

                Assert.All(voyage[first..(last + 1)], cell => Assert.True(finder.IsSea(cell)));

                // One cell of open water for a coaster, two to five for the high sea.
                (int least, int most) = highSea ? (2, 5) : (0, 1);
                Assert.InRange(finder.LongestCrossing(voyage), least, most);
            }
        }

        Assert.True(seen > 10, $"Only {seen} ways were checked.");
    }

    [Fact]
    public void WaysAreIdenticalAcrossRuns()
    {
        string first = WorldExporter.ToJson(HistoryRun.Execute(WithWays(11)).ToExport());
        string second = WorldExporter.ToJson(HistoryRun.Execute(WithWays(11)).ToExport());

        Assert.Contains("\"HighSea\"", first);
        Assert.True(first == second, "Two runs of one seed differ.");
    }

    [Fact]
    public void AWorldWithoutThemHasNoWays()
    {
        HistoryRun run = HistoryRun.Execute(TestWorlds.Standard() with { Years = 120 });

        Assert.NotEmpty(run.World.TradeRoutes);
        Assert.All(run.World.TradeRoutes, route => Assert.Empty(route.Ways));

        string json = WorldExporter.ToJson(run.ToExport());
        Assert.DoesNotContain("\"ways\"", json);
        Assert.DoesNotContain("realWays", json);
    }

    /// <summary>A neighbour across the seam is reached across the seam.</summary>
    [Fact]
    public void AWayCrossesTheSeam()
    {
        WorldState world = WorldBuilder.Create(WithWays(42) with { EastWestPeriodic = true });
        int width = world.Config.WorldSize;
        int crossed = 0;

        for (int z = 256; z < width - 256; z += 64)
        {
            Settlement west = Town(world, "Marrow", 128, z);
            Settlement east = Town(world, "Quell", width - 128, z);

            if (world.Wayfinder.Find(west, east, TradeRouteMode.Overland, highSea: false) is not { } way) continue;
            if (way.Kind != RouteWayKind.Land) continue;

            // Straight across is 256. The long way round could not be under 3,840.
            Assert.True(way.Length < width / 2, $"At {z} the way is {way.Length:F0} long.");
            crossed++;
        }

        Assert.True(crossed > 5, $"Only {crossed} pairs had dry ground at the seam.");
    }

    /// <summary>
    /// Ships leave the coast forty years after a yard began, return to it when the yard is lost, and
    /// wait forty years again for a new one.
    /// </summary>
    [Fact]
    public void ShipsTakeTheHighSeaFortyYearsAfterAYard()
    {
        WorldState world = HistoryRun.Execute(WithWays(11)).World;
        TradeRoute sample = world.TradeRoutes.First(
            route => route.Ways.Count > 1 && route.Ways[^1].Kind == RouteWayKind.HighSea);

        Settlement a = Town(world, "Marrow", sample.SettlementAId);
        Settlement b = Town(world, "Quell", sample.SettlementBId);
        var route = new TradeRoute(
            world.TradeRoutes.NextId, a.Id, b.Id, TradeRouteMode.Coastal, foundedYear: 90, traffic: 0.6);

        PracticeHolding Yard(int since) =>
            new(Craft.Shipwright, since, PracticeOrigin.Arose, EntityId.None, EntityId.None);

        PracticeHolding yard = Yard(100);
        b.Practices.Add(yard);
        for (int year = 90; year < 180; year++) RouteWays.Keep(world, route, year);

        yard.LostYear = 180;
        for (int year = 180; year < 200; year++) RouteWays.Keep(world, route, year);

        b.Practices.Add(Yard(200));
        for (int year = 200; year < 260; year++) RouteWays.Keep(world, route, year);

        Assert.Equal(
            new[]
            {
                (90, RouteWayKind.Coast), (140, RouteWayKind.HighSea),
                (180, RouteWayKind.Coast), (240, RouteWayKind.HighSea),
            },
            route.Ways.Select(way => (way.Since, way.Kind)));
        Assert.True(route.Ways[1].Length < route.Ways[0].Length);
        Assert.Equal(route.Ways[0].Length, route.Ways[2].Length);
        Assert.Equal(RouteWayKind.Coast, route.WayAt(139)!.Kind);
        Assert.Equal(RouteWayKind.HighSea, route.WayAt(140)!.Kind);
    }

    /// <summary>A leg is charged its way, until a road replaces it.</summary>
    [Fact]
    public void AJourneyIsChargedTheWayAndThenTheRoad()
    {
        WorldState world = WorldBuilder.Create(TestWorlds.Small());
        Settlement a = Town(world, "Marrow", 100, 100);
        Settlement b = Town(world, "Quell", 340, 100);
        var route = new TradeRoute(
            world.TradeRoutes.NextId, a.Id, b.Id, TradeRouteMode.Overland, foundedYear: 1, traffic: 0.5);
        world.TradeRoutes.Add(route);

        Assert.Equal(40, TravelSystem.DurationDays(world, a.Id, b.Id, route, 10));

        route.Ways.Add(new RouteWay(10, RouteWayKind.Land, 360.0));
        Assert.Equal(40, TravelSystem.DurationDays(world, a.Id, b.Id, route, 9));
        Assert.Equal(60, TravelSystem.DurationDays(world, a.Id, b.Id, route, 10));
        Assert.Equal(30, Itineraries.Find(world, a.Id, b.Id, 10)!.OneWayDays);
        Assert.True(TravelSystem.Ground(route, 240.0, 10) > 1.0);

        route.Road = new Road(
            new[] { new RoadPoint(100, 100), new RoadPoint(340, 100) },
            RoadGrade.Track, builtYear: 20, pavedYear: null, length: 300.0);
        Assert.Equal(50, TravelSystem.DurationDays(world, a.Id, b.Id, route, 20));
    }

    /// <summary>With no route to follow a march goes over the country, or straight where there is none.</summary>
    [Fact]
    public void AMarchWithoutARouteGoesOverTheCountry()
    {
        WorldState world = HistoryRun.Execute(WithWays(7) with { Years = 60 }).World;
        int longer = 0;

        foreach (Settlement from in world.Settlements)
        {
            foreach (Settlement to in world.Settlements)
            {
                double straight = world.Distance(from.X, from.Z, to.X, to.Z);
                double way = Itineraries.OverlandDistance(world, from, to);
                Assert.True(way >= straight - 0.001);
                if (way > straight + 1.0) longer++;
            }
        }

        Assert.True(longer > 0, "Every march was a straight line.");
    }

    [Fact]
    public void FindingAWaySamplesNoTerrain()
    {
        var counter = new CountingTerrainSampler(
            new ProceduralTerrainSampler(42, TerrainBounds.Square(4096)));
        WorldState world = WorldBuilder.Create(
            new WorldConfig { Seed = 42, Years = 1, RealWays = true }, counter);
        Settlement from = world.Settlements[0];
        long before = counter.SampleCount;

        foreach (Settlement to in world.Settlements)
        {
            world.Wayfinder.Find(from, to, TradeRouteMode.Overland, highSea: true);
            world.Wayfinder.Find(from, to, TradeRouteMode.Coastal, highSea: true);
            world.Wayfinder.OverCountry(from, to);
        }

        Assert.Equal(before, counter.SampleCount);
    }

    private static Settlement Town(WorldState world, string name, EntityId sameplace) =>
        Town(world, name, world.Settlements[sameplace].X, world.Settlements[sameplace].Z);

    private static Settlement Town(WorldState world, string name, int x, int z)
    {
        var town = new Settlement(
            world.Settlements.NextId, world.Civilizations[0].Id, world.Regions[0].Id, name, x, z,
            foundedYear: world.StartYear, population: 500);
        world.Settlements.Add(town);
        return town;
    }
}
