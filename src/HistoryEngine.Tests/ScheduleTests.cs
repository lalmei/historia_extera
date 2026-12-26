using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Peoples;
using HistoryEngine.World;
using Xunit;

namespace HistoryEngine.Tests;

/// <summary>Contacts, tensions and wars an author asks for at given dates.</summary>
public sealed class ScheduleTests : IDisposable
{
    private readonly string _folder =
        Directory.CreateTempSubdirectory("historia-schedule-").FullName;

    public void Dispose() => Directory.Delete(_folder, recursive: true);

    /// <summary>Two placid peoples who, left alone, would hardly quarrel.</summary>
    private PeoplePack Pack(
        string schedule, string facts = "", string eras = "", int apart = 400, string? branch = null)
    {
        File.WriteAllText(
            Path.Combine(_folder, PeoplePack.FileName),
            $$"""
            {"format":1,"peoples":[
              {"id":"a","name":"Aans","homeland":{"x":900,"z":1000},"values":{"aggression":0.1,"mercantile":0.9,"expansionism":0.9} },
              {"id":"b","name":"Bens","homeland":{"x":{{900 + apart}},"z":1000},"values":{"aggression":0.1,"mercantile":0.9,"expansionism":0.9} }],
             "schedule":[{{schedule}}]}
            """);

        string folder = Path.Combine(_folder, AuthoredHistory.FolderName);
        Directory.CreateDirectory(folder);
        string file = Path.Combine(folder, "a.json");
        if (facts.Length + eras.Length > 0)
        {
            File.WriteAllText(file, $"{{\"people\":\"a\",\"eras\":[{eras}],\"facts\":[{facts}]}}");
        }
        else
        {
            File.Delete(file);
        }

        if (branch is null) return PeoplePack.Load(_folder);

        string path = Path.Combine(_folder, "branch.json");
        File.WriteAllText(path, $"[{branch}]");
        return PeoplePack.Load(_folder, path);
    }

    private static WorldState Run(PeoplePack pack, ulong seed = 42, int years = 150, int size = 2048) =>
        HistoryRun.Execute(
            new WorldConfig { Seed = seed, Years = years, WorldSize = size, MapRasterResolution = 32 }
                .WithPeoples(pack),
            peoples: pack).World;

    private static Scheduled Of(WorldState world, string id) =>
        world.History!.Schedule(world).Single(one => one.Id == id);

    private static Civilization Realm(WorldState world, string id) =>
        world.Civilizations[world.Peoples!.RealmOf(id)];

    private static List<War> Between(WorldState world) =>
        world.Wars.Where(war => HistoryLock.IsPair(war, Realm(world, "a").Id, Realm(world, "b").Id)).ToList();

    private static int YearOf(WorldState world, int date) => HistoryLock.YearOf(world.EndYear, date);

    [Fact]
    public void AWarBreaksOutInItsYearAndIsTold()
    {
        WorldState world = Run(Pack(
            """{"id":"w","do":"War","people":"b","with":"a","at":-40,"over":"Conquest","text":"The upper pastures."}"""));

        War war = Assert.Single(Between(world), one => one.StartYear == YearOf(world, -40));
        Assert.Equal(Realm(world, "b").Id, war.AggressorId);
        Assert.Equal(CasusBelli.Conquest, war.Cause);
        Assert.True(Of(world, "w").Done, Of(world, "w").What);

        HistoryEvent told = Assert.Single(world.Chronicle.Events, one => one.Kind == EventKind.HistoryWritten);
        Assert.Equal(war.StartYear, told.Year);
        Assert.Equal("The upper pastures.", told.Data!["text"]);
    }

    [Fact]
    public void AWarWithAWindowBreaksOutInsideItOnce()
    {
        WorldState world = Run(Pack("""{"id":"w","do":"War","people":"a","with":"b","from":-60,"to":-50}"""));

        Assert.True(Of(world, "w").Done, Of(world, "w").What);
        Assert.Contains(Between(world), war =>
            war.StartYear >= YearOf(world, -60) && war.StartYear <= YearOf(world, -50));
    }

    [Fact]
    public void AQuietEraLetsAScheduledWarInAndNoOther()
    {
        WorldState world = Run(Pack(
            """{"id":"w","do":"War","people":"b","with":"a","at":-40}""",
            eras: """{"id":"quiet","title":"Quiet","from":-150,"to":0,"invent":"Minor"}"""));

        Assert.True(Of(world, "w").Done, Of(world, "w").What);
        Assert.Single(world.Wars);
        Assert.DoesNotContain(HistoryCheck.Of(world), one => one.Verdict == Verdict.Contradicted);
    }

    [Fact]
    public void AFactForbiddingWarNarrowsTheWindow()
    {
        WorldState world = Run(Pack(
            """{"id":"w","do":"War","people":"b","with":"a","from":-60,"to":-50}""",
            facts: """{"id":"calm","kind":"Never","what":["War"],"from":-58,"to":0}"""));

        Assert.True(Of(world, "w").Done, Of(world, "w").What);
        War war = Assert.Single(Between(world), one => one.StartYear >= YearOf(world, -60));
        Assert.True(war.StartYear < YearOf(world, -58));

        // Asked for, not known: the fact ends it.
        Assert.Equal(YearOf(world, -58), Math.Max(war.EndYear!.Value, YearOf(world, -58)));
        Assert.DoesNotContain(HistoryCheck.Of(world), one => one.Verdict == Verdict.Contradicted);
    }

    [Fact]
    public void ATensionHoldsOpinionsDownAndNamesTheCause()
    {
        const string Tension =
            """{"id":"t","do":"Tension","people":"a","with":"b","from":-100,"to":0,"level":0.9,"over":"Conquest"}""";
        WorldState tense = Run(Pack(Tension));
        WorldState calm = Run(Pack(string.Empty));

        double Opinion(WorldState world) => Diplomacy.Relation(Realm(world, "a"), Realm(world, "b"));

        Assert.True(Opinion(tense) < -0.6, $"{Opinion(tense)}");
        Assert.True(Opinion(calm) > Opinion(tense) + 0.3, $"{Opinion(calm)}");
        Assert.True(Of(tense, "t").Done);
        Assert.All(
            Between(tense).Where(war => war.StartYear >= YearOf(tense, -100)),
            war => Assert.Equal(CasusBelli.Conquest, war.Cause));
    }

    [Fact]
    public void ATruceEndsAScheduledWarAndKeepsThePeace()
    {
        WorldState world = Run(Pack(
            """
            {"id":"w","do":"War","people":"b","with":"a","at":-60},
            {"id":"t","do":"Truce","people":"a","with":"b","from":-58,"to":-20},
            {"id":"hate","do":"Tension","people":"a","with":"b","from":-50,"to":-20,"level":1.0}
            """));

        Assert.True(Of(world, "t").Done, Of(world, "t").What);
        foreach (War war in Between(world))
        {
            Assert.False(war.StartYear >= YearOf(world, -58) && war.StartYear <= YearOf(world, -20), war.Name);
            if (war.StartYear < YearOf(world, -58)) Assert.True(war.EndYear <= YearOf(world, -58));
        }
    }

    [Fact]
    public void AnAllianceHoldsUntilItsDate()
    {
        WorldState world = Run(Pack(
            """
            {"id":"cold","do":"Opinion","people":"a","with":"b","at":-61,"level":-1.0},
            {"id":"pact","do":"Alliance","people":"a","with":"b","from":-60,"to":-10}
            """));

        Assert.True(Of(world, "pact").Done, Of(world, "pact").What);
        Assert.DoesNotContain(world.Chronicle.Events, one => one.Kind == EventKind.AllianceBroken
            && one.Year > YearOf(world, -60) && one.Year <= YearOf(world, -10));
        Assert.DoesNotContain(Between(world), war =>
            war.StartYear >= YearOf(world, -60) && war.StartYear <= YearOf(world, -10));
    }

    [Fact]
    public void AContactJoinsPeoplesOutOfReach()
    {
        const int Far = 5500;
        WorldState apart = Run(Pack(string.Empty, apart: Far), years: 60, size: 8192);
        WorldState met = Run(
            Pack("""{"id":"c","do":"Contact","people":"a","with":"b","at":-30}""", apart: Far), years: 60, size: 8192);

        Assert.True(
            Diplomacy.Proximity(apart, Realm(apart, "a"), Realm(apart, "b")) > Diplomacy.ContactRange,
            "the two are not far enough apart for this test to say anything");
        Assert.False(Realm(apart, "a").Relations.ContainsKey(Realm(apart, "b").Id));
        Assert.True(Realm(met, "a").Relations.ContainsKey(Realm(met, "b").Id));
        Assert.True(Realm(met, "b").Relations.ContainsKey(Realm(met, "a").Id));
    }

    [Fact]
    public void PeoplesWithoutContactHaveNoDealings()
    {
        WorldState free = Run(Pack(string.Empty));
        WorldState world = Run(Pack(
            string.Empty, facts: """{"id":"alone","kind":"Never","what":["Contact"],"with":"b"}"""));

        Assert.True(Realm(free, "a").Relations.ContainsKey(Realm(free, "b").Id));
        Assert.False(Realm(world, "a").Relations.ContainsKey(Realm(world, "b").Id));
        Assert.Empty(Between(world));
        Assert.Equal(Verdict.Kept, HistoryCheck.Of(world).Single(one => one.Id == "alone").Verdict);
    }

    [Fact]
    public void ARulerDiesUnlessTheHistoryKeepsThem()
    {
        const string Death = """{"id":"d","do":"RulerDies","people":"a","at":-50}""";
        WorldState world = Run(Pack(Death));
        Assert.True(Of(world, "d").Done, Of(world, "d").What);
        Assert.Contains(Realm(world, "a").RulerIds, id => world.Figures[id].DeathYear == YearOf(world, -50));

        WorldState kept = Run(Pack(
            Death, facts: """{"id":"r","kind":"Ruler","name":"Tobbin","from":-60,"to":-40,"text":"Tobbin reigns."}"""));
        Assert.False(Of(kept, "d").Done);
        Assert.Contains("Tobbin", Of(kept, "d").What);
    }

    [Fact]
    public void ValuesChangeTheTemperOfARealm()
    {
        WorldState world = Run(Pack("""{"id":"v","do":"Values","people":"a","at":0,"values":{"aggression":1.0}}"""));

        Assert.True(Realm(world, "a").BaseValues.Aggression > 0.9);
    }

    [Theory]
    [InlineData(42UL)]
    [InlineData(7UL)]
    [InlineData(99UL)]
    public void ABranchLeavesTheYearsBeforeItAlone(ulong seed)
    {
        const string Pact = """{"id":"pact","do":"Alliance","people":"a","with":"b","from":-90,"to":-70}""";
        WorldState trunk = Run(Pack(Pact), seed);
        PeoplePack changed = Pack(Pact, branch: """{"id":"w","do":"War","people":"b","with":"a","at":-50}""");
        WorldState branch = Run(changed, seed);

        Assert.Equal(-50, changed.BranchesAt);
        int year = YearOf(branch, -50);
        Assert.Equal(Before(trunk), Before(branch));
        Assert.Contains(Between(branch), war => war.StartYear == year);

        List<string> Before(WorldState world) => world.Chronicle.Events
            .Where(one => one.Year < year)
            .Select(one => $"{one.Year} {one.Kind} {one.Subject} {one.Object} {one.Location} {Narration.Render(one, world.NameOf)}")
            .ToList();
    }

    [Fact]
    public void ABranchReplacesAnInstructionOfTheSameId()
    {
        const string Early = """{"id":"w","do":"War","people":"b","with":"a","at":-80}""";
        PeoplePack plain = Pack(Early);
        PeoplePack moved = Pack(Early, branch: """{"id":"w","do":"War","people":"b","with":"a","at":-30}""");

        Assert.Equal(-30, Assert.Single(moved.Schedule).At);
        Assert.Equal(-80, moved.BranchesAt);
        Assert.NotEqual(plain.Digest, moved.Digest);
    }

    [Theory]
    [InlineData("""{"id":"x","do":"War","people":"a","at":-10}""", "'with'")]
    [InlineData("""{"id":"x","do":"War","people":"a","with":"a","at":-10}""", "'with'")]
    [InlineData("""{"id":"x","do":"Tension","people":"a","with":"b","from":-20,"to":-10}""", "'level'")]
    [InlineData("""{"id":"x","do":"Tension","people":"a","with":"b","at":-20,"level":0.5}""", "'from' and 'to'")]
    [InlineData("""{"id":"x","do":"Truce","people":"a","with":"b","from":-10,"to":-20}""", "'from' must come before")]
    [InlineData("""{"id":"x","do":"Contact","people":"a","with":"b","at":-20,"level":0.5}""", "means nothing")]
    [InlineData("""{"id":"x","do":"War","people":"a","with":"b","at":-10,"over":"RelicClaim"}""", "RelicClaim")]
    [InlineData("""{"id":"x","do":"War","people":"a","with":"b","at":-10,"colour":1}""", "colour")]
    [InlineData("""{"id":"x","do":"War","people":"a","with":"b","at":-10},{"id":"y","do":"Truce","people":"b","with":"a","from":-20,"to":-5}""", "contradicts schedule 'x'")]
    public void AMistakeStopsTheRun(string schedule, string expected)
    {
        var fault = Assert.Throws<PeoplePackException>(() => Pack(schedule));
        Assert.Contains(expected, fault.Message);
    }

    [Theory]
    [InlineData("""{"id":"calm","kind":"Never","what":["War"]}""")]
    [InlineData("""{"id":"calm","kind":"Never","what":["Contact"],"with":"b"}""")]
    public void AnInstructionThatContradictsAFactStopsTheRun(string fact)
    {
        var fault = Assert.Throws<PeoplePackException>(() =>
            Pack("""{"id":"x","do":"War","people":"b","with":"a","from":-20,"to":-10}""", facts: fact));
        Assert.Contains("contradicts fact 'calm'", fault.Message);
    }

    [Fact]
    public void AScheduleInItsOwnFileTakesThePlaceOfThePacks()
    {
        const string InPack = """{"id":"old","do":"Contact","people":"a","with":"b","at":-90}""";
        string before = Pack(InPack).Digest;
        string file = Path.Combine(_folder, PeoplePack.ScheduleName);
        File.WriteAllText(file,
            """[{"id":"new","do":"Tension","people":"a","with":"b","from":-60,"to":-30,"level":0.5,"over":"Conquest","note":"why"}]""");

        PeoplePack pack = PeoplePack.Load(_folder);
        Assert.NotEqual(before, pack.Digest);
        WorldState world = Run(pack);
        Serialization.ExportInstruction told = Assert.Single(Origins.Of(world)!.Schedule);
        Assert.Equal(("new", CasusBelli.Conquest, "why", false), (told.Id, told.Over, told.Note, told.Adopted));

        File.WriteAllText(file, "[]");
        Assert.Empty(PeoplePack.Load(_folder).Schedule);
        File.WriteAllText(file, """[{"id":"x","do":"Tension","people":"a","with":"b","at":-60}]""");
        Assert.Contains("schedule 'x'", Assert.Throws<PeoplePackException>(() => PeoplePack.Load(_folder)).Message);
        File.Delete(file);
        Assert.Equal(before, PeoplePack.Load(_folder).Digest);
    }
}
