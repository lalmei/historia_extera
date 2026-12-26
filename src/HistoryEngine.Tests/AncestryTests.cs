using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Peoples;
using HistoryEngine.Serialization;
using HistoryEngine.World;
using Xunit;

namespace HistoryEngine.Tests;

/// <summary>The first eras handed over to a history.</summary>
public sealed class AncestryTests : IDisposable
{
    private readonly string _folder = Directory.CreateTempSubdirectory("historia-ancestry-").FullName;

    public void Dispose() => Directory.Delete(_folder, recursive: true);

    /// <summary>Eight by eight places over the whole map, with one culture for each quarter.</summary>
    private static string Everywhere()
    {
        var places = new List<string>();
        for (int i = 0; i < 64; i++)
        {
            int x = i % 8, z = i / 8, culture = 1 + (x < 4 ? 0 : 1) + (z < 4 ? 0 : 2);
            places.Add(FormattableString.Invariant(
                $$"""{"x":{{(x + 0.5) / 8}},"z":{{(z + 0.5) / 8}},"people":{{100 + i}},"villages":1,"life":"farming","culture":{{culture}},"since":3000}"""));
        }

        return $$"""
            {"format":1,"seed":1,"planet":"p","eras":[{"id":"firstPeople","from":108000,"to":8000},{"id":"farming","from":8000,"to":0}],
             "cell":{"x":0.125,"z":0.125},
             "cultures":[
               {"id":0,"parent":null,"before":108000,"x":0.5,"z":0.5,"skill":"fire"},
               {"id":1,"parent":0,"before":60000,"x":0.2,"z":0.2,"skill":"nets"},
               {"id":2,"parent":0,"before":40000,"x":0.8,"z":0.2,"skill":"hunting"},
               {"id":3,"parent":1,"before":9000,"x":0.2,"z":0.8,"skill":"sewing"},
               {"id":4,"parent":2,"before":5000,"x":0.8,"z":0.8,"skill":"fishing"}],
             "places":[{{string.Join(",", places)}}],
             "hearths":[{"practice":"crops","before":6000,"culture":2,"x":0.8,"z":0.2}]}
            """;
    }

    private PeoplePack Pack(string origins = """{"file":"origins.json","realms":2}""", string? file = null, int appears = 120)
    {
        File.WriteAllText(Path.Combine(_folder, "origins.json"), file ?? Everywhere());
        File.WriteAllText(Path.Combine(_folder, PeoplePack.FileName),
            $$$"""
            {"format":1,"origins":{{{origins}}},"peoples":[
              {"id":"a","name":"Aans","appears":{{{appears}}},"homeland":{"x":900,"z":1000}},
              {"id":"b","name":"Bens","appears":100,"homeland":{"x":1300,"z":1000}}]}
            """);
        return PeoplePack.Load(_folder);
    }

    private static HistoryRun Run(PeoplePack pack, int years = 150) => HistoryRun.Execute(
        new WorldConfig { Seed = 42, Years = years, WorldSize = 2048, MapRasterResolution = 32 }.WithPeoples(pack),
        peoples: pack);

    [Fact]
    public void EveryPeopleHasAncestorsAndThePackNamesOnlyItsOwn()
    {
        HistoryRun run = Run(Pack());
        WorldState world = run.World;
        ExportOrigins origins = Origins.Of(world)!.Origins!;

        Assert.Equal(new[] { "a", "b", null, null }, origins.Descents.Select(one => one.People));
        Assert.All(origins.Descents, one => Assert.Equal(0, one.Line[^1]));
        Assert.All(origins.Descents, one => Assert.False(one.CivilizationId.IsNone));
        Assert.Equal(4, origins.Descents.Select(one => one.Line[0]).Distinct().Count());
        Assert.Equal(6, origins.Kin.Count);

        Assert.All(origins.Descents.Skip(2), one => Assert.InRange(
            world.Civilizations[one.CivilizationId].TerritoryRegionIds.Count, 0, AuthoredFounding.SmallRealmRegions));

        // The small realms do not get a head start on the written ones.
        int first = world.EndYear - 120 + 1;
        Assert.All(origins.Descents.Skip(2), one =>
            Assert.Equal(first, world.Civilizations[one.CivilizationId].FoundedYear));
        Assert.Equal(WorldExporter.Fingerprint(run.ToExport()), WorldExporter.Fingerprint(Run(Pack()).ToExport()));
    }

    [Theory]
    [InlineData(1, 1, 0)]
    [InlineData(1, 3, 9000)]
    [InlineData(1, 2, 60000)]
    [InlineData(3, 4, 60000)]
    [InlineData(4, 2, 5000)]
    public void PeoplesPartedWhenTheirLinesDid(int one, int other, int before) =>
        Assert.Equal(before, Pack().Before!.Parted(one, other));

    [Fact]
    public void TheOthersJoinWhoeverTakesTheirCountryOnce()
    {
        // One place to a region and one culture to a place, so that any new country brings somebody in.
        IEnumerable<int> all = Enumerable.Range(0, 256);
        string cultures = string.Join(",", all.Select(
            i => $$"""{"id":{{i}},"before":900,"x":0.5,"z":0.5,"skill":"fire"}"""));
        string places = string.Join(",", all.Select(i => FormattableString.Invariant(
            $$"""{"x":{{(i % 16 + 0.5) / 16}},"z":{{(i / 16 + 0.5) / 16}},"people":9,"villages":0,"life":"gathering","culture":{{i}},"since":900}""")));
        string file = $$"""{"format":1,"cell":{"x":0.0625,"z":0.0625},"cultures":[{{cultures}}],"places":[{{places}}]}""";

        WorldState world = Run(Pack("""{"file":"origins.json","realms":0}""", file, 390), 400).World;
        IReadOnlyList<Absorbed> joined = world.Peoples!.Ancestry!.Joined;

        Assert.NotEmpty(joined);
        Assert.Equal(joined.Count, joined.Select(one => one.Culture).Distinct().Count());
        Assert.Equal(joined.Count, world.Chronicle.Events.Count(
            one => one.Kind == EventKind.HistoryWritten && one.DataValue("origin") is not null));
        Assert.DoesNotContain(joined, one => world.Peoples.Ancestry.Descents.Any(line =>
            line.From.Culture == one.Culture
            && world.Civilizations[one.Realm].Name == (line.People == "a" ? "Aans" : "Bens")));

        WorldState quiet = Run(Pack("""{"file":"origins.json","realms":0,"rest":"Remain"}""", file, 390), 400).World;
        Assert.Empty(quiet.Peoples!.Ancestry!.Joined);
        Assert.Equal(world.Settlements.Count, quiet.Settlements.Count);
    }

    [Fact]
    public void WhoeverHasAnEmptyHomelandCameFromTheNearestPeople()
    {
        string far = """
            {"format":1,"cell":{"x":0.05,"z":0.05},"cultures":[{"id":7,"before":108000,"x":0.9,"z":0.9,"skill":"fire"}],
             "places":[{"x":0.9,"z":0.9,"people":50,"villages":0,"life":"gathering","culture":7,"since":100}]}
            """;
        Ancestry ancestry = Run(Pack("""{"file":"origins.json","realms":0}""", far)).World.Peoples!.Ancestry!;
        Assert.All(ancestry.Descents, one => Assert.True(one.Came));
    }

    [Theory]
    [InlineData("""{"realms":1}""", null, "needs a 'file'")]
    [InlineData("""{"file":"../x.json"}""", null, "outside the pack")]
    [InlineData("""{"file":"origins.json","kingdoms":1}""", null, "unknown key 'kingdoms'")]
    [InlineData("""{"file":"origins.json"}""", """{"format":2}""", "expected 1, found 2")]
    [InlineData("""{"file":"origins.json"}""", """{"format":1,"cell":{"x":1,"z":1},"cultures":[],"places":[{"x":0.5,"z":0.5,"people":1,"villages":0,"life":"farming","culture":3,"since":1}]}""", "impossible value")]
    public void AMistakeIsNamed(string origins, string? file, string said) =>
        Assert.Contains(said, Assert.Throws<PeoplePackException>(() => Pack(origins, file)).Message);
}
