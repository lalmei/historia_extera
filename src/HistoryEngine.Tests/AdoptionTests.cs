using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Peoples;
using HistoryEngine.Serialization;
using HistoryEngine.World;
using Xunit;

namespace HistoryEngine.Tests;

/// <summary>Pieces of one world that become facts of the next.</summary>
public sealed class AdoptionTests : IDisposable
{
    private readonly string _folder = Directory.CreateTempSubdirectory("historia-adoption-").FullName;

    public AdoptionTests() => File.WriteAllText(
        Path.Combine(_folder, PeoplePack.FileName),
        """
        {"format":1,"peoples":[
          {"id":"a","name":"Aans","homeland":{"x":900,"z":1000}},
          {"id":"b","name":"Bens","homeland":{"x":1300,"z":1000}}]}
        """);

    public void Dispose() => Directory.Delete(_folder, recursive: true);

    private void Adopt(string file, string json)
    {
        string folder = Path.Combine(_folder, AdoptedPieces.FolderName);
        Directory.CreateDirectory(folder);
        File.WriteAllText(Path.Combine(folder, file), json);
    }

    private static WorldState Run(PeoplePack pack, ulong seed) =>
        HistoryRun.Execute(
            new WorldConfig { Seed = seed, Years = 150, WorldSize = 2048, MapRasterResolution = 32 }.WithPeoples(pack),
            peoples: pack).World;

    [Theory]
    [InlineData(42)]
    [InlineData(7)]
    public void WhatWasAdoptedHappensInAnotherWorld(int seed)
    {
        Adopt("first.json",
            """
            {"source":"seed 3","facts":{
              "a":[{"id":"t","kind":"TownFounded","at":-90,"name":"Dunmere"},
                   {"id":"r","kind":"Ruler","from":-60,"to":-50,"name":"Tobbin","sex":"Male","age":30,"text":"The reign of Tobbin."}],
              "b":[{"id":"w","kind":"War","at":-40,"with":"a","over":"Conquest"},
                   {"id":"p","kind":"Peace","at":-35,"with":"a"}]}}
            """);
        Adopt("second.json",
            """{"schedule":[{"id":"l","do":"Alliance","people":"a","with":"b","from":-30,"to":-10}]}""");

        WorldState world = Run(PeoplePack.Load(_folder), (ulong)seed);

        Assert.DoesNotContain(HistoryCheck.Of(world), one => one.Verdict == Verdict.Contradicted);
        Assert.Contains(world.Settlements, town => town.Name == "Dunmere");
        War war = Assert.Single(world.Wars, one => one.StartYear == HistoryLock.YearOf(world.EndYear, -40));
        Assert.Equal((CasusBelli.Conquest, HistoryLock.YearOf(world.EndYear, -35)), (war.Cause, war.EndYear));
        Assert.True(Assert.Single(world.History!.Schedule(world)).Done);

        ExportAuthored authored = Origins.Of(world)!;
        Assert.All(authored.Peoples.SelectMany(people => people.Facts), fact => Assert.True(fact.Adopted));
        Assert.Contains(war.Id, authored.Canon);
    }

    [Fact]
    public void AnAdoptionJoinsTheWrittenHistoryAndChangesThePack()
    {
        string before = PeoplePack.Load(_folder).Digest;
        Directory.CreateDirectory(Path.Combine(_folder, AdoptedPieces.FolderName));
        Assert.Equal(before, PeoplePack.Load(_folder).Digest);

        Directory.CreateDirectory(Path.Combine(_folder, AuthoredHistory.FolderName));
        File.WriteAllText(Path.Combine(_folder, AuthoredHistory.FolderName, "a.json"),
            """{"people":"a","facts":[{"id":"law","kind":"Law","at":-20,"text":"No fires after dusk."}]}""");
        string written = PeoplePack.Load(_folder).Digest;
        Adopt("one.json", """{"facts":{"a":[{"id":"n","kind":"Text","at":-10,"text":"A quiet year."}]}}""");

        PeoplePack pack = PeoplePack.Load(_folder);
        Assert.NotEqual(written, pack.Digest);
        Assert.Equal(new[] { null, "adopted/one.json" }, pack.Peoples[0].History!.Facts.Select(fact => fact.Adopted));
        Assert.Null(pack.Peoples[1].History);
    }

    [Theory]
    [InlineData("""{"facts":{"c":[]}}""", "no people 'c'")]
    [InlineData("""{"facts":{"a":[{"id":"x","kind":"War","at":-10}]}}""", "adopted/bad.json, fact 'x'")]
    [InlineData("""{"fact":{}}""", "unknown key 'fact'")]
    [InlineData("""{"facts":{"a":[{"id":"x","kind":"Text","at":-10,"text":"One.","seen":1}]}}""", "adopted/bad.json, fact 'x'")]
    public void AMistakeNamesItsFile(string json, string said)
    {
        Adopt("bad.json", json);
        PeoplePackException fault = Assert.Throws<PeoplePackException>(() => PeoplePack.Load(_folder));
        Assert.Contains("adopted/bad.json", fault.Message);
        Assert.Contains(said, fault.Message);
    }
}
