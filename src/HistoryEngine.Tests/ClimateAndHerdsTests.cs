using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Serialization;
using HistoryEngine.Systems;
using HistoryEngine.Terrain;
using HistoryEngine.World;
using Xunit;

namespace HistoryEngine.Tests;

/// <summary>Slow climates, herds, fisheries and the sickness of beasts.</summary>
public sealed class ClimateAndHerdsTests : IDisposable
{
    private readonly string _directory = Directory.CreateTempSubdirectory("historia-climate-").FullName;

    public void Dispose() => Directory.Delete(_directory, recursive: true);

    private static WorldConfig With(WorldFeatures features, ulong seed = 42, int years = 200) =>
        TestWorlds.Standard(seed) with { Years = years, Features = features };

    private static Region Country(double temperature, double rainfall, double height = 200.0) => new(
        EntityId.Region(0), new TerrainBounds(0, 0, 128, 128), Biome.Grassland, 0.6, height, rainfall, temperature,
        0.1, true, false, false, 0.0, 0.0, 0.1);

    [Fact]
    public void TheRecordOpensInThePresentClimateAndSwingsSlowly()
    {
        for (ulong seed = 1; seed <= 30; seed++)
        {
            Assert.Equal((0.0, 0.0), ClimateState.Swing(seed, 0));
            for (int age = 1; age < 1000; age++)
            {
                (double warmth, double rain) = ClimateState.Swing(seed, age);
                (double before, double rainBefore) = ClimateState.Swing(seed, age - 1);
                Assert.InRange(Math.Abs(warmth - before), 0.0, 0.10);
                Assert.InRange(Math.Abs(rain - rainBefore), 0.0, 0.02);
                Assert.InRange(warmth, -2.1, 2.1);
                Assert.InRange(rain, -0.25, 0.25);
            }
        }
    }

    [Fact]
    public void WhatAClimateDoesDependsOnTheCountry()
    {
        Region north = Country(3.0, 0.6), high = Country(11.0, 0.6, 1600.0), hot = Country(27.0, 0.6);
        Region mild = Country(12.0, 0.6), dry = Country(12.0, 0.2), marsh = Country(12.0, 0.95);

        Assert.True(ClimateState.Shift(north, -1.5, 0.0) < -0.05);
        Assert.True(ClimateState.Shift(high, -1.5, 0.0) < ClimateState.Shift(mild, -1.5, 0.0));
        Assert.True(ClimateState.Shift(hot, -1.5, 0.0) > 0.0);
        Assert.True(ClimateState.Shift(dry, 0.0, -0.15) < ClimateState.Shift(mild, 0.0, -0.15));
        Assert.True(ClimateState.Shift(marsh, 0.0, -0.15) > 0.0);
        Assert.InRange(ClimateState.Shift(north, -9.0, -0.9), -0.20, -0.19);
    }

    [Fact]
    public void AshSpoilsTheNextSummersAndNoOther()
    {
        var clear = new ClimateState(1);
        var veiled = new ClimateState(1);
        for (int year = 1; year <= 20; year++)
        {
            clear.Open(5, year);
            veiled.Open(5, year);
            if (year == 10) veiled.Veils.Add(new AshVeil(EntityId.Settlement(0), year));
        }

        for (int i = 0; i < 20; i++)
        {
            if (i is >= 10 and <= 12) Assert.True(veiled.Warmth[i] < clear.Warmth[i]);
            else Assert.Equal(clear.Warmth[i], veiled.Warmth[i]);
        }
    }

    [Fact]
    public void TheClimateIsWrittenDownAndItsPeriodsAreFew()
    {
        WorldExport export = HistoryRun.Execute(With(WorldFeatures.Climate, years: 300)).ToExport();
        ExportClimate climate = export.Features!.Climate!;

        Assert.Equal(300, climate.Warmth.Count);
        Assert.Equal(300, climate.Rain.Count);
        Assert.InRange(climate.Periods.Count, 1, 4);
        Assert.Equal(
            climate.Periods.Select(one => one.StartYear),
            export.Events.Where(one => one.Kind == EventKind.ClimatePeriodBegan).Select(one => one.Year));
    }

    [Fact]
    public void BeastsSuitTheirCountry()
    {
        Assert.Equal(Beast.Reindeer, Beasts.On(Country(-3.0, 0.5)));
        Assert.Equal(Beast.Sheep, Beasts.On(Country(10.0, 0.4)));
        Assert.Equal(Beast.Cattle, Beasts.On(Country(12.0, 0.55)));
        Assert.Equal(Beast.Goats, Beasts.On(Country(20.0, 0.5, 1500.0)));
        Assert.True(Beasts.Kin(Beast.Cattle, Beast.Buffalo));
        Assert.False(Beasts.Kin(Beast.Cattle, Beast.Sheep));
    }

    [Fact]
    public void LostBeastsAndEmptyWaterFeedFewer()
    {
        var town = new Settlement(EntityId.Settlement(0), EntityId.Civilization(0), EntityId.Region(0), "Dunmere", 0, 0, 1, 500)
        {
            Specialization = SettlementSpecialization.Fishing,
        };
        var ground = new FishingGround(1, false, 2000.0, 1);
        var herd = new TownHerd(town.Id, Beast.Sheep, 1, ground, 0.0);
        Assert.Equal(1.0, herd.LandYield(town));
        Assert.Equal(1.0, herd.CatchYield(town));

        herd.Level = 0.4;
        Assert.Equal(0.82, herd.LandYield(town), 6);
        ground.Stock = 0.05;
        Assert.Equal(0.35, herd.CatchYield(town), 6);
        Assert.Equal(0.82 * 0.92, herd.LandYield(town), 6);

        town.Specialization = SettlementSpecialization.Trade;
        Assert.Equal(1.0, herd.CatchYield(town));
    }

    [Fact]
    public void EveryTownKeepsSomethingAndTheRecordHoldsTogether()
    {
        WorldExport export = HistoryRun.Execute(With(WorldFeatures.Herds, years: 300)).ToExport();
        ExportHerds herds = export.Features!.Herds!;
        var grounds = herds.Grounds.Select(one => one.Id).ToHashSet();

        Assert.All(
            export.Settlements.Where(one => one.AbandonedYear is null),
            town => Assert.Contains(herds.Towns, one => one.SettlementId == town.Id));
        Assert.All(herds.Towns, one => Assert.All(one.Levels, level => Assert.InRange(level, 5, 130)));
        Assert.All(herds.Grounds, one => Assert.All(one.Stocks, stock => Assert.InRange(stock, 2, 100)));
        Assert.All(herds.Towns, one => Assert.True(one.Ground is null || grounds.Contains(one.Ground.Value)));

        // One line where a murrain begins and one where it ends, however far it went.
        Assert.Equal(herds.Murrains.Count, export.Events.Count(one => one.Kind == EventKind.MurrainBegan));
        Assert.Contains(herds.Murrains, one => one.Towns.Count > 1);
        foreach (ExportMurrain murrain in herds.Murrains)
        {
            Assert.Equal(murrain.Towns.Count, murrain.Towns.Select(one => one.SettlementId).Distinct().Count());
            Assert.All(murrain.Towns.Skip(1), one => Assert.Contains(murrain.Towns, from => from.SettlementId == one.FromId));
        }
    }

    [Theory]
    [InlineData(WorldFeatures.Climate)]
    [InlineData(WorldFeatures.Herds)]
    [InlineData(WorldFeatures.Climate | WorldFeatures.Herds)]
    public void AHistoryPutDownAndTakenUpAgainIsTheSame(WorldFeatures features)
    {
        WorldConfig config = With(features);
        string expected = WorldExporter.ToJson(HistoryRun.Execute(config).ToExport());

        string path = Path.Combine(_directory, "world.json.gz");
        HistoryRun first = HistoryRun.Execute(config with { Years = 125 });
        WorldFile.Write(path, first.ToStreamedExport());
        first.SaveState(path);

        Assert.Equal(expected, WorldExporter.ToJson(HistoryRun.Continue(path, config.Years).ToExport()));
    }
}
