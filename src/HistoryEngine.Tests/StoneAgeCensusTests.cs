using System.Text.Json;
using HistoryEngine.Entities;
using HistoryEngine.Serialization;
using HistoryEngine.Systems;
using HistoryEngine.World;
using Xunit;

namespace HistoryEngine.Tests;

public sealed class StoneAgeCensusTests
{
    private static readonly double[] Foragers = { .8, .7, .6, .5, .5, .5, .5, .4, .9, .88, .95, .3, .7, .6, .2 };

    private static object Fishers(int region, double column, int people = 225, int traits = 4) => new
    {
        region, x = column / 128, y = 23.5 / 64, settled = 2000, people, culture = 1,
        minority = 2, share = .25, skills = Foragers, traits = Enumerable.Repeat(.5, traits), land = 40, water = 195, crops = 0,
    };

    private static object Farmers(
        int region, double column, int people = 4200, double storage = .95, int culture = 1, double row = 23.5) => new
    {
        region, x = column / 128, y = row / 64, settled = 3500, people,
        culture, minority = 2, share = culture == 2 ? 0 : .25,
        skills = Foragers.Select((v, i) => i == 10 ? storage : v), land = 900, water = 50, crops = 3500,
        farm = new { stage = "farming", knowledge = .9, effort = .7, selection = .83, origin = 0, from = 1, since = 3700 },
    };

    private static StoneAgeCensus Census(params object[] communities) => Recorded(communities);

    /// <summary>A second homeland and names are what a census may add. Two neighbours stand in for its people.</summary>
    private static StoneAgeCensus Named(int? secondRoot = null, int secondBirth = 0, string[]? names = null, int traits = 4) =>
        Recorded([Fishers(1, 10.5, traits: traits), Farmers(2, 11.5)], secondRoot, secondBirth, names);

    private static StoneAgeCensus Recorded(
        object[] communities, int? secondRoot = null, int secondBirth = 0, string[]? names = null) => new(JsonSerializer.Serialize(new
    {
        version = 1, seed = 42, eastWestPeriodic = true, year = 8000,
        skillNames = "foraging toolmaking fire tracking cordage hunting shelter hides fishing herbalism preservation sewing nets watercraft navigation".Split(' '),
        cultures = Enumerable.Range(0, 3).Select(id => new
        {
            id, parent = id == 0 || id == secondRoot ? (int?)null : 0,
            year = id == secondRoot ? secondBirth : id * 1000, region = id, founding = Foragers, specialty = 0, name = names?[id],
        }),
        origins = new[] { new { region = 1, year = 3300, culture = 1 } },
        communities,
    }));

    private static WorldConfig Config(StoneAgeCensus census) =>
        new WorldConfig { Seed = 42, EastWestPeriodic = true, Years = 2, InitialCivilizations = 7 }
            .WithPrehistory(census);

    private static WorldConfig Config(double storage = .95) =>
        Config(Census(Fishers(1, 10.5), Farmers(2, 11.5, storage: storage)));

    [Fact]
    public void AnotherHomelandMustBeginWithTheFirst()
    {
        JsonElement cultures = Named(secondRoot: 2).Snapshot.GetProperty("cultures");
        Assert.Equal(JsonValueKind.Null, cultures[2].GetProperty("parent").ValueKind);
        Assert.Throws<InvalidDataException>(() => Named(secondRoot: 2, secondBirth: 1000));
    }

    [Fact]
    public void APeopleKeepsTheNameItGaveItself()
    {
        static List<string> Names(StoneAgeCensus census) =>
            WorldBuilder.Create(Config(census)).Cultures.Select(culture => culture.Name).ToList();

        Assert.Equal(new[] { "Tobbin", "Marrow" }, Names(Named(names: ["Quell", "Tobbin", "Marrow"], traits: 8)));

        // Two peoples of one name are told apart: the later one is named by the engine, as before.
        List<string> twins = Names(Named(names: ["Quell", "Tobbin", "Tobbin"]));
        Assert.Equal("Tobbin", twins[0]);
        Assert.NotEqual("Tobbin", twins[1]);

        Assert.Throws<InvalidDataException>(() => Named(names: ["Quell", "To bbin", "Marrow"]));
        Assert.Throws<InvalidDataException>(() => Named(traits: 5));
    }

    [Fact]
    public void OpeningCensusPrecedesAnnualChanges()
    {
        WorldState world = WorldBuilder.Create(Config());
        Assert.Equal(1, world.Year);
        Assert.Equal(2, world.EndYear);
        Assert.Equal(2, world.Cultures.Count); // The city's minority survives. Its extinct ancestor does not.
        Civilization realm = Assert.Single(world.Civilizations);
        Assert.Equal(4200, realm.Population);
        Settlement seat = Assert.Single(world.Settlements); // The fishers next door are not a city.
        Assert.Equal(seat.Id, realm.CapitalId);
        Assert.True(seat.IsCapital);
        Assert.Equal(4200, seat.Population);
        Assert.Equal(.25, seat.Inherited!.Share);
        Assert.Equal(SettlementSpecialization.Farming, seat.Specialization);
        Assert.Equal(368, seat.X);
        Assert.Equal(1504, seat.Z);
        Assert.True(seat.Holds(Craft.Apothecary));
        Assert.False(seat.Holds(Craft.Goldsmith));
        Assert.Equal(realm.Id, world.Regions[seat.RegionId].Owner);
        Assert.Single(world.Regions, r => !r.Owner.IsNone);
        Assert.NotEqual(GovernmentForm.Chiefdom, world.CultureOf(realm).Government);

        WorldExport result = HistoryRun.Execute(Config()).ToExport();
        Assert.Equal(0, result.Meta.StartYear);
        Assert.Equal(2, result.Meta.YearsSimulated);
        ExportSeries track = result.Series.Single(s => s.Entity == realm.Id && s.Metric == "population");
        Assert.Equal(0, track.FromYear);
        Assert.Equal(3, track.Values.Count);
        Assert.Equal(4200, track.Values[0]);
        var source = result.Prehistory!.Value;
        // The census keeps everyone, whether or not the record opens with them.
        Assert.Equal(3, source.GetProperty("census").GetProperty("cultures").GetArrayLength());
        Assert.Equal(2, source.GetProperty("census").GetProperty("communities").GetArrayLength());
        Assert.Equal(2, source.GetProperty("cultures").GetArrayLength());
        JsonElement link = Assert.Single(source.GetProperty("settlements").EnumerateArray());
        Assert.Equal(2, link.GetProperty("region").GetInt32());
        Assert.Equal("City", link.GetProperty("tier").GetString());
        Assert.Equal(WorldExporter.Fingerprint(result), WorldExporter.Fingerprint(HistoryRun.Execute(Config()).ToExport()));
    }

    [Fact]
    public void ACrowdedStoneAgeOpensOnSixSeparateCityStates()
    {
        // The richest land is one block of neighbours, and every one of them outnumbers the rest.
        var peoples = new List<object>();
        for (int i = 0; i < 20; i++) peoples.Add(Farmers(i, 10.5 + i, 9000 - i, culture: 1 + i % 2));
        for (int i = 20; i < 40; i++) peoples.Add(Farmers(i, 10.5 + (i - 20) * 5, 5000 - i, culture: 1 + i % 2, row: 50.5));
        for (int i = 40; i < 60; i++) peoples.Add(Fishers(i, 60.5 + i - 40, 20000));

        WorldState world = WorldBuilder.Create(Config(Census(peoples.ToArray())));
        Assert.Equal(6, world.Config.InitialCivilizations);
        Assert.Equal(6, world.Civilizations.Count);
        Assert.Equal(6, world.Settlements.Count);
        Assert.Equal(2, world.Cultures.Count); // Cities of one people are still separate realms.
        Assert.Equal(6, world.Settlements.Select(s => s.CivilizationId).Distinct().Count());
        Assert.Equal(9000, world.Settlements[0].Population);
        foreach (Settlement city in world.Settlements)
        {
            Assert.True(city.IsCapital);
            Assert.Equal("farming", city.Inherited!.Stage);
            foreach (Settlement other in world.Settlements)
            {
                if (other.Id == city.Id) continue;
                Assert.True(world.DistanceSquared(city.X, city.Z, other.X, other.Z) > 200 * 200);
            }
        }
    }

    [Fact]
    public void ARecordBegunBeforeFarmingOpensOnTheLargestCommunities()
    {
        WorldState world = WorldBuilder.Create(Config(Census(
            Enumerable.Range(1, 9).Select(i => Fishers(i, 10.5 + i * 8, 200 + i)).ToArray())));
        Assert.Equal(6, world.Civilizations.Count);
        Assert.Equal(209, world.Settlements[0].Population);
        Assert.All(world.Settlements, s => Assert.Equal(SettlementSpecialization.Fishing, s.Specialization));
        Assert.All(world.Cultures, c => Assert.Equal(GovernmentForm.Chiefdom, c.Government));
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
        Assert.Throws<InvalidDataException>(() => Census(Fishers(1, 10.5), Farmers(2, 10.5)));
        Assert.Throws<InvalidDataException>(() => Census(Farmers(2, 11.5, storage: 2)));
        Assert.Throws<InvalidDataException>(() => WorldBuilder.Create(Config() with { Seed = 4 }));
        Assert.Throws<InvalidDataException>(() => WorldBuilder.Create(Config() with { EastWestPeriodic = false }));
    }
}
