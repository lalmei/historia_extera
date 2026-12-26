using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Peoples;
using HistoryEngine.Serialization;
using HistoryEngine.World;
using Xunit;

namespace HistoryEngine.Tests;

/// <summary>Histories written by an author, held true while the engine invents around them.</summary>
public sealed class WrittenHistoryTests : IDisposable
{
    private readonly string _folder =
        Directory.CreateTempSubdirectory("historia-history-").FullName;

    public void Dispose() => Directory.Delete(_folder, recursive: true);

    /// <summary>Two peoples, close and quarrelsome, the first of them with the given history.</summary>
    private PeoplePack Pack(string facts, string eras = "", string second = "", string other = "")
    {
        File.WriteAllText(
            Path.Combine(_folder, PeoplePack.FileName),
            """
            {"format":1,"peoples":[
              {"id":"a","name":"Aans","capital":"Aanholt","homeland":{"x":900,"z":1000},"values":{"aggression":0.9,"expansionism":0.9}},
              {"id":"b","name":"Bens","homeland":{"x":1300,"z":1000},"values":{"aggression":0.9,"expansionism":0.9}
            """ + other + """
            }],
             "relations":[{"from":"a","to":"b","opinion":-0.9},{"from":"b","to":"a","opinion":-0.9}]}
            """);

        string folder = Path.Combine(_folder, AuthoredHistory.FolderName);
        Directory.CreateDirectory(folder);
        Write("a", facts, eras);
        if (second.Length > 0) Write("b", second, "");
        return PeoplePack.Load(_folder);

        void Write(string id, string written, string spans) => File.WriteAllText(
            Path.Combine(folder, id + ".json"),
            $"{{\"people\":\"{id}\",\"eras\":[{spans}],\"facts\":[{written}]}}");
    }

    private static WorldState Run(PeoplePack pack, ulong seed = 42, int years = 150) =>
        HistoryRun.Execute(
            new WorldConfig { Seed = seed, Years = years, WorldSize = 2048, MapRasterResolution = 32 }
                .WithPeoples(pack),
            peoples: pack).World;

    private static Finding Of(WorldState world, string id) =>
        HistoryCheck.Of(world).Single(finding => finding.Id == id);

    private static bool Wars(HistoryEvent entry, EntityId realm) =>
        entry.Kind == EventKind.WarDeclared && (entry.Subject == realm || entry.Object == realm);

    [Fact]
    public void TheExampleKeepsItsHistory()
    {
        PeoplePack pack = PeoplePack.Load(
            Path.GetFullPath(Path.Combine(EngineSource.Root, "..", "..", "examples", "peoples")));
        WorldState world = Run(pack, years: 200);
        IReadOnlyList<Finding> findings = HistoryCheck.Of(world);

        Assert.DoesNotContain(findings, finding => finding.Verdict == Verdict.Contradicted);
        Assert.Equal(Verdict.Kept, Of(world, "wickstead").Verdict);
        Assert.Equal(Verdict.Kept, Of(world, "place:Wickstead").Verdict);
        Assert.Equal(Verdict.Shown, Of(world, "oil-law").Verdict);

        HistoryEvent law = world.Chronicle.Events.Single(
            e => e.Kind == EventKind.HistoryWritten && e.Data!.GetOrDefault("fact", "") == "oil-law");
        Assert.Equal("Nobody may be refused oil in winter.", law.Data!["text"]);
        Assert.Equal(81, law.Year);
        Assert.All(world.History!.Schedule(world), one => Assert.True(one.Done, $"{one.Id}: {one.What}"));
    }

    [Fact]
    public void TheSameHistoryGivesTheSameWorld()
    {
        const string facts = "{\"id\":\"t\",\"kind\":\"TownFounded\",\"at\":-60,\"name\":\"Newholt\"}";
        string Print(PeoplePack pack) => WorldExporter.Fingerprint(HistoryRun.Execute(
            new WorldConfig { Seed = 7, Years = 80, WorldSize = 2048, MapRasterResolution = 32 }
                .WithPeoples(pack),
            peoples: pack).ToExport());

        PeoplePack first = Pack(facts);
        PeoplePack again = Pack(facts);
        Assert.Equal(Print(first), Print(again));
        Assert.NotEqual(first.Digest, Pack(facts.Replace("-60", "-59")).Digest);
    }

    /// <summary>What an author compares when they change one line.</summary>
    [Fact]
    public void AFactLeavesTheYearsBeforeItAsTheyWere()
    {
        const string plain = "{\"id\":\"x\",\"kind\":\"Text\",\"at\":0,\"text\":\"The end.\"}";
        WorldState without = Run(Pack(plain), years: 120);
        WorldState with = Run(
            Pack(plain + ",{\"id\":\"f\",\"kind\":\"Famine\",\"at\":-40,\"loss\":0.5}"), years: 120);

        int year = 120 - 40 + 1;
        IEnumerable<string> Before(WorldState world) => world.Chronicle.Events
            .Where(e => e.Year < year).Select(e => $"{e.Year}/{e.Day}/{e.Kind}/{e.Subject}/{e.Object}/{e.Location}");

        Assert.Equal(Before(without), Before(with));
        Assert.NotEqual(
            without.Chronicle.Events.Count, with.Chronicle.Events.Count);
    }

    /// <summary>Starved nearly to nothing, year after year, the seat still stands.</summary>
    [Fact]
    public void TheCapitalOutlivesAnything()
    {
        string famines = string.Join(",", Enumerable.Range(0, 12).Select(i =>
            $"{{\"id\":\"f{i}\",\"kind\":\"Famine\",\"at\":{-120 + (i * 8)},\"loss\":0.9}}"));
        WorldState world = Run(Pack(famines));
        Civilization realm = world.Civilizations[world.Peoples!.RealmOf("a")];

        Assert.True(realm.IsActive);
        Assert.Equal("Aanholt", world.Settlements[realm.CapitalId].Name);
        Assert.Equal(Verdict.Kept, Of(world, "place:Aanholt").Verdict);
        Assert.NotEmpty(world.History!.Prevented);
    }

    [Fact]
    public void ProtectedGroundCannotBeCeded()
    {
        WorldState world = Run(Pack("{\"id\":\"x\",\"kind\":\"Text\",\"at\":0,\"text\":\"The end.\"}"), years: 60);
        Civilization ours = world.Civilizations[world.Peoples!.RealmOf("a")];
        Civilization theirs = world.Civilizations[world.Peoples!.RealmOf("b")];
        Region home = world.Regions[world.Settlements[ours.CapitalId].RegionId];
        Region foreign = world.Regions[world.Settlements[theirs.CapitalId].RegionId];

        Assert.False(world.History!.MayPass(world, home, ours, theirs, byRevolt: false));
        Assert.False(world.History.MayPass(world, home, ours, theirs, byRevolt: true));

        // Only a people with a history is under the lock.
        Assert.True(world.History.MayPass(world, foreign, theirs, ours, byRevolt: false));
    }

    [Fact]
    public void AForbiddenWarIsNeverFoughtThoughBothSidesWouldHaveIt()
    {
        const string text = "{\"id\":\"x\",\"kind\":\"Text\",\"at\":0,\"text\":\"The end.\"}";
        const string never = ",{\"id\":\"n\",\"kind\":\"Never\",\"what\":[\"War\"]}";

        int before = 0;
        foreach (ulong seed in new ulong[] { 42, 7, 99 })
        {
            WorldState free = Run(Pack(text), seed);
            before += free.Chronicle.Events.Count(e => Wars(e, free.Peoples!.RealmOf("a")));

            WorldState barred = Run(Pack(text + never), seed);
            Assert.DoesNotContain(barred.Chronicle.Events, e => Wars(e, barred.Peoples!.RealmOf("a")));
            Assert.Equal(Verdict.Kept, Of(barred, "n").Verdict);
        }

        // Without this the test would pass in worlds where nobody ever met.
        Assert.True(before > 0);
    }

    [Fact]
    public void AWrittenWarBeginsAndEndsWhenItIsWritten()
    {
        WorldState world = Run(Pack(
            "{\"id\":\"w\",\"kind\":\"War\",\"at\":-60,\"with\":\"b\"},"
            + "{\"id\":\"p\",\"kind\":\"Peace\",\"at\":-52,\"with\":\"b\"}",
            eras: "{\"id\":\"e\",\"title\":\"Quiet\",\"from\":-150,\"to\":0,\"invent\":\"Minor\"}"));

        War war = Assert.Single(world.Wars, w => w.Involves(world.Peoples!.RealmOf("a")));
        Assert.Equal(150 - 60 + 1, war.StartYear);
        Assert.Equal(150 - 52 + 1, war.EndYear);
        Assert.DoesNotContain(HistoryCheck.Of(world), f => f.Verdict == Verdict.Contradicted);
    }

    [Fact]
    public void ATownIsFoundedKeptAndLostWhenWritten()
    {
        WorldState world = Run(Pack(
            "{\"id\":\"t\",\"kind\":\"TownFounded\",\"at\":-100,\"name\":\"Newholt\"},"
            + "{\"id\":\"l\",\"kind\":\"TownLost\",\"at\":-30,\"name\":\"Newholt\",\"text\":\"Newholt was left to the crows.\"}"));

        Settlement town = Assert.Single(world.Settlements, s => s.Name == "Newholt");
        Assert.Equal(150 - 100 + 1, town.FoundedYear);
        Assert.Equal(150 - 30 + 1, town.AbandonedYear);
        Assert.Equal(Verdict.Kept, Of(world, "l").Verdict);
        Assert.Contains(world.Chronicle.Events, e => e.Kind == EventKind.HistoryWritten && e.Location == town.Id);
    }

    [Fact]
    public void ProsperityFeedsMorePeople()
    {
        const string text = "{\"id\":\"x\",\"kind\":\"Text\",\"at\":0,\"text\":\"The end.\"}";
        int Seat(WorldState world) =>
            world.Settlements[world.Civilizations[world.Peoples!.RealmOf("a")].CapitalId].Population;

        int plain = Seat(Run(Pack(text)));
        int rich = Seat(Run(Pack(
            text + ",{\"id\":\"g\",\"kind\":\"Prosperity\",\"from\":-100,\"to\":0,\"factor\":2,\"name\":\"Aanholt\"}")));
        Assert.True(rich > plain * 1.3, $"{rich} against {plain}");
    }

    /// <summary>Asked of worlds that do dig, or there would be nothing to forbid.</summary>
    [Fact]
    public void ForbiddenMinesAreNeverDug()
    {
        const string text = "{\"id\":\"x\",\"kind\":\"Text\",\"at\":0,\"text\":\"The end.\"}";
        int Mines(WorldState world) => world.Settlements.Count(s =>
            s.FoundedBy == world.Peoples!.RealmOf("a")
            && (s.Specialization == SettlementSpecialization.Mining || s.Site == SiteCharacter.Mine));

        int before = 0;
        foreach (ulong seed in new ulong[] { 42, 7, 99, 3 })
        {
            before += Mines(Run(Pack(text), seed));
            Assert.Equal(0, Mines(Run(Pack(
                text + ",{\"id\":\"n\",\"kind\":\"Never\",\"what\":[\"Mine\"]}"), seed)));
        }

        Assert.True(before > 0);
    }

    /// <summary>The check has to be able to say no, or its yes is worth nothing.</summary>
    [Fact]
    public void AWorldThatBreaksAFactIsFoundOut()
    {
        WorldState world = Run(Pack("{\"id\":\"n\",\"kind\":\"Never\",\"what\":[\"War\"]}"), years: 40);
        EntityId ours = world.Peoples!.RealmOf("a");
        EntityId theirs = world.Peoples!.RealmOf("b");
        Assert.Equal(Verdict.Kept, Of(world, "n").Verdict);

        // Declared behind the lock's back, as a system nobody taught to ask would.
        Civilization one = world.Civilizations[ours];
        Civilization two = world.Civilizations[theirs];
        Warfare.Declare(
            world, two, one, CasusBelli.Conquest, EntityId.None, EntityId.None, EntityId.None,
            Diplomacy.Frontline(world, two, one), 40);
        world.Settlements[one.CapitalId].AbandonedYear = 40;

        Assert.Contains("WarDeclared", Of(world, "n").Why);
        Assert.Equal(Verdict.Contradicted, Of(world, "place:Aanholt").Verdict);
    }

    [Fact]
    public void WhatIsDatedBeforeTheRunIsSaidToBeOutsideIt()
    {
        WorldState world = Run(Pack("{\"id\":\"old\",\"kind\":\"Text\",\"at\":-500,\"text\":\"Long ago.\"}"), years: 20);
        Assert.Equal(Verdict.OutsideTheRun, Of(world, "old").Verdict);
    }

    [Theory]
    [InlineData("{\"id\":\"f\",\"kind\":\"Text\",\"at\":-5}", "needs a 'text'")]
    [InlineData("{\"id\":\"f\",\"kind\":\"Text\",\"text\":\"t\"}", "needs a date")]
    [InlineData("{\"id\":\"f\",\"kind\":\"Text\",\"text\":\"t\",\"at\":5}", "count back")]
    [InlineData("{\"id\":\"f\",\"kind\":\"Famine\",\"at\":-5,\"los\":0.5}", "unknown key 'los'")]
    [InlineData("{\"id\":\"f\",\"kind\":\"Plague\",\"at\":-5,\"loss\":0.5}", "means nothing for Plague")]
    [InlineData("{\"id\":\"f\",\"kind\":\"TownLost\",\"at\":-5,\"name\":\"Nowhere\"}", "neither the capital")]
    [InlineData("{\"id\":\"f\",\"kind\":\"War\",\"at\":-5,\"with\":\"c\"}", "another people")]
    [InlineData("{\"id\":\"f\",\"kind\":\"Peace\",\"at\":-5,\"with\":\"b\"}", "ends no written war")]
    [InlineData(
        "{\"id\":\"f\",\"kind\":\"War\",\"at\":-5,\"with\":\"b\"},{\"id\":\"n\",\"kind\":\"Never\",\"what\":[\"War\"]}",
        "contradicts fact 'n'")]
    public void AMistakeStopsTheRunAndIsNamed(string facts, string expected)
    {
        var fault = Assert.Throws<PeoplePackException>(() => Pack(facts));
        Assert.Contains(expected, fault.Message);
        Assert.Contains("history/a.json", fault.Message);
    }

    [Fact]
    public void AnEffectCannotComeBeforeThePeopleButATaleCan()
    {
        const string tale = "{\"id\":\"t\",\"kind\":\"Text\",\"at\":-90,\"text\":\"Reeds.\"}";
        const string famine = "{\"id\":\"f\",\"kind\":\"Famine\",\"at\":-90}";
        const string end = "{\"id\":\"x\",\"kind\":\"Text\",\"at\":0,\"text\":\"The end.\"}";

        WorldState world = Run(Pack(end, second: tale, other: ",\"appears\":50"), years: 100);
        HistoryEvent told = world.Chronicle.Events.Single(
            e => e.Kind == EventKind.HistoryWritten && e.Data!["fact"] == "t");
        Assert.True(told.Subject.IsNone);
        Assert.Equal("Bens", told.Data!["people"]);

        Assert.Contains("before the people appears", Assert.Throws<PeoplePackException>(
            () => Pack(end, second: famine, other: ",\"appears\":50")).Message);
    }
}
