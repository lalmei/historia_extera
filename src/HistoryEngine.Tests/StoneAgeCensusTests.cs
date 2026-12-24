using System.Text.Json;
using HistoryEngine.Entities;
using HistoryEngine.Serialization;
using HistoryEngine.Systems;
using HistoryEngine.World;
using Xunit;

namespace HistoryEngine.Tests;

public sealed class StoneAgeCensusTests
{
    private static StoneAgeCensus Census(double storage = .95, bool duplicate = false)
    {
        var skills = new double[] { .8, .7, .6, .5, .5, .5, .5, .4, .9, .88, storage, .3, .7, .6, .2 };
        return new StoneAgeCensus(JsonSerializer.Serialize(new
        {
            version = 1, seed = 42, eastWestPeriodic = true, year = 8000,
            skillNames = "foraging toolmaking fire tracking cordage hunting shelter hides fishing herbalism preservation sewing nets watercraft navigation".Split(' '),
            cultures = Enumerable.Range(0, 3).Select(id => new
            {
                id, parent = id == 0 ? (int?)null : 0, year = id * 1000, region = id, founding = skills, specialty = 0,
            }),
            origins = new[] { new { region = 1, year = 3300, culture = 1 } },
            communities = new object[]
            {
                new
                {
                    region = 1, x = 10.5 / 128, y = 23.5 / 64, settled = 2000, people = 225, culture = 1,
                    minority = 2, share = .25, skills, land = 40, water = 195, crops = 0,
                },
                new
                {
                    region = 2, x = (duplicate ? 10.5 : 11.5) / 128, y = 23.5 / 64, settled = 3500, people = 4200,
                    culture = 1, minority = 1, share = 0, skills, land = 900, water = 50, crops = 3500,
                    farm = new { stage = "farming", knowledge = .9, effort = .7, selection = .83, origin = 0, from = 1, since = 3700 },
                },
            },
        }));
    }

    private static WorldConfig Config(double storage = .95) =>
        new WorldConfig { Seed = 42, EastWestPeriodic = true, Years = 2, InitialCivilizations = 7 }
            .WithPrehistory(Census(storage));

    [Fact]
    public void OpeningCensusPrecedesAnnualChanges()
    {
        WorldState world = WorldBuilder.Create(Config());
        Assert.Equal(1, world.Year);
        Assert.Equal(2, world.EndYear);
        Assert.Equal(2, world.Cultures.Count); // The minority survives. Its extinct ancestor has no polity.
        Civilization realm = Assert.Single(world.Civilizations);
        Assert.Equal(4425, realm.Population);
        Assert.Equal(2, world.Settlements.Count);
        Settlement seat = world.Settlements[realm.CapitalId];
        Assert.Equal(4200, seat.Population);
        Assert.Equal(SettlementSpecialization.Farming, seat.Specialization);
        Assert.Equal(368, seat.X);
        Assert.Equal(1504, seat.Z);
        Assert.True(seat.Holds(Craft.Apothecary));
        Assert.False(seat.Holds(Craft.Goldsmith));
        Settlement coast = world.Settlements[1];
        Assert.Equal(.25, coast.Inherited!.Share);
        Assert.Equal(SettlementSpecialization.Fishing, coast.Specialization);
        Assert.NotEqual(coast.RegionId, seat.RegionId);
        foreach (var town in world.Settlements) Assert.Equal(realm.Id, world.Regions[town.RegionId].Owner);

        WorldExport result = HistoryRun.Execute(Config()).ToExport();
        Assert.Equal(0, result.Meta.StartYear);
        Assert.Equal(2, result.Meta.YearsSimulated);
        ExportSeries track = result.Series.Single(s => s.Entity == realm.Id && s.Metric == "population");
        Assert.Equal(0, track.FromYear);
        Assert.Equal(3, track.Values.Count);
        Assert.Equal(4425, track.Values[0]);
        var source = result.Prehistory!.Value;
        Assert.Equal(3, source.GetProperty("census").GetProperty("cultures").GetArrayLength());
        Assert.Equal(2, source.GetProperty("cultures").GetArrayLength());
        Assert.Equal("City", source.GetProperty("settlements")[0].GetProperty("tier").GetString());
        Assert.Equal(WorldExporter.Fingerprint(result), WorldExporter.Fingerprint(HistoryRun.Execute(Config()).ToExport()));
    }

    [Fact]
    public void InheritanceSurvivesExportAndSplitAdvancement()
    {
        WorldConfig config = Config();
        WorldState world = WorldBuilder.Create(config);
        var simulator = new Simulator();
        simulator.Advance(world, 1);
        Assert.Equal(2, world.Year);
        simulator.Run(world);
        var uninterrupted = HistoryRun.Execute(config).ToExport();
        var split = WorldExporter.Build(world, simulator, simulationSamples: 0);
        string json = WorldExporter.ToJson(uninterrupted);
        // Direct WorldBuilder use skips the counting sampler.
        Assert.Equal(json, WorldExporter.ToJson(split with { Meta = uninterrupted.Meta }));
        Assert.Equal(json, WorldExporter.ToJson(WorldExporter.FromJson(json)));
    }

    /// <summary>These begin in year 0, so their length and their last year are the same number.</summary>
    [Fact]
    public void AnInheritedHistoryCanBeStoppedAndContinued()
    {
        WorldConfig config = Config() with { Years = 60 };
        string whole = WorldExporter.ToJson(HistoryRun.Execute(config).ToExport());
        string shorter = WorldExporter.ToJson(HistoryRun.Execute(config with { Years = 20 }).ToExport());
        HistoryRun stopped = HistoryRun.Execute(config, null, world => world.Year < 21);
        Assert.Equal(shorter, WorldExporter.ToJson(stopped.ToExport()));

        string directory = Directory.CreateTempSubdirectory("historia-inherited-").FullName;
        try
        {
            string path = Path.Combine(directory, "world.json.gz");
            WorldFile.Write(path, stopped.ToExport());
            stopped.SaveState(path);
            Assert.Equal(whole, WorldExporter.ToJson(HistoryRun.Continue(path, 60).ToExport()));
        }
        finally
        {
            Directory.Delete(directory, recursive: true);
        }
    }

    [Fact]
    public void InheritedStorageBuffersPoorHarvests()
    {
        static double Capacity(WorldConfig config)
        {
            var world = WorldBuilder.Create(config);
            var town = world.Settlements[0];
            var realm = world.Civilizations[0];
            return PopulationSystem.CapacityOf(world, realm, world.CultureOf(realm), town,
                world.Regions[town.RegionId], 0, 0, 1, 0);
        }
        Assert.NotEqual(Config().ConfigHash, Config(.11).ConfigHash);
        Assert.True(Capacity(Config()) > Capacity(Config(.11)));
    }

    [Fact]
    public void BadHandoffsNeverFallBackToRandomFounders()
    {
        Assert.Throws<InvalidDataException>(() => Census(duplicate: true));
        Assert.Throws<InvalidDataException>(() => Census(2));
        Assert.Throws<InvalidDataException>(() => WorldBuilder.Create(Config() with { Seed = 4 }));
        Assert.Throws<InvalidDataException>(() => WorldBuilder.Create(Config() with { EastWestPeriodic = false }));
    }
}
