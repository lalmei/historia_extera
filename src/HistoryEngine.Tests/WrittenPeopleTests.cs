using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Peoples;
using HistoryEngine.Serialization;
using HistoryEngine.World;
using Xunit;

namespace HistoryEngine.Tests;

/// <summary>Rulers and other people an author named, each of them someone in the simulation.</summary>
/// <remarks>Facts are written with single quotes here, and turned into JSON by <see cref="Pack"/>.</remarks>
public sealed class WrittenPeopleTests : IDisposable
{
    private const int Years = 150;
    private const string End = "{'id':'x','kind':'Text','at':0,'text':'The end.'}";
    private const string Elective = ",'government':'Monarchy','succession':'Elective'";

    private readonly string _folder =
        Directory.CreateTempSubdirectory("historia-people-").FullName;

    public void Dispose() => Directory.Delete(_folder, recursive: true);

    /// <summary>Two peoples, the first with the given facts and any further fields.</summary>
    private PeoplePack Pack(string facts, string people = "", string history = "")
    {
        string pack =
            "{'format':1,'peoples':["
            + "{'id':'a','name':'Aans','capital':'Aanholt','homeland':{'x':900,'z':1000}" + people + "},"
            + "{'id':'b','name':'Bens','homeland':{'x':1300,'z':1000}}]}";
        File.WriteAllText(Path.Combine(_folder, PeoplePack.FileName), Json(pack));

        string folder = Path.Combine(_folder, AuthoredHistory.FolderName);
        Directory.CreateDirectory(folder);
        File.WriteAllText(
            Path.Combine(folder, "a.json"), Json("{'people':'a'" + history + ",'facts':[" + facts + "]}"));
        return PeoplePack.Load(_folder);
    }

    private static string Json(string text) => text.Replace('\'', '"');

    private static HistoryRun Execute(PeoplePack pack, ulong seed = 42) =>
        HistoryRun.Execute(
            new WorldConfig { Seed = seed, Years = Years, WorldSize = 2048, MapRasterResolution = 32 }
                .WithPeoples(pack),
            peoples: pack);

    private static WorldState Run(PeoplePack pack, ulong seed = 42) => Execute(pack, seed).World;

    private static int Year(int date) => Math.Min(Years, Years + date + 1);

    private static Civilization Realm(WorldState world) =>
        world.Civilizations[world.Peoples!.RealmOf("a")];

    private static void AssertKept(WorldState world, params string[] ids)
    {
        IReadOnlyList<Finding> findings = HistoryCheck.Of(world);
        Assert.Empty(findings.Where(f => f.Verdict == Verdict.Contradicted));
        foreach (string id in ids) Assert.Equal(Verdict.Kept, findings.Single(f => f.Id == id).Verdict);
    }

    /// <summary>The person the chronicle ties to a written sentence.</summary>
    private static Figure Cast(WorldState world, string fact)
    {
        HistoryEvent told = world.Chronicle.Events.Single(
            e => e.Kind == EventKind.HistoryWritten && e.Data!["fact"] == fact);
        return world.Figures[Assert.Single(told.Extra!, id => id.Kind == EntityKind.Figure)];
    }

    private static List<(Figure Ruler, OfficeHolding Office)> Reigns(WorldState world)
    {
        Civilization realm = Realm(world);
        var reigns = new List<(Figure Ruler, OfficeHolding Office)>();
        foreach (EntityId id in realm.RulerIds.Distinct())
        {
            Figure ruler = world.Figures[id];
            foreach (OfficeHolding held in ruler.Offices)
            {
                if (held.Kind == OfficeKind.Ruler && held.CivilizationId == realm.Id) reigns.Add((ruler, held));
            }
        }

        return reigns.OrderBy(reign => reign.Office.FromYear).ToList();
    }

    private static bool Covers(OfficeHolding held, int year) =>
        held.FromYear <= year && (held.ToYear is null || held.ToYear >= year);

    [Fact]
    public void WrittenRulersReignAsTheyWereWritten()
    {
        WorldState world = Run(Pack(
            "{'id':'first','kind':'Ruler','at':-150,'name':'Marrow','sex':'Female','text':'Marrow was the first.'},"
            + "{'id':'old','kind':'Ruler','at':-80,'name':'Tobbin','sex':'Male','age':60,'dies':-76,'text':'Tobbin grew old.'},"
            + "{'id':'again','kind':'Ruler','at':-78,'name':'Tobbin','text':'Tobbin made a law.'}"));
        AssertKept(world, "first", "old", "again");

        Figure first = Cast(world, "first");
        Assert.Equal("Marrow", first.Name);
        Assert.Equal(Sex.Female, first.Sex);
        Assert.Equal(Realm(world).RulerIds[0], first.Id);

        Figure old = Cast(world, "old");
        Assert.Equal(Sex.Male, old.Sex);
        Assert.InRange(old.AgeIn(Year(-80)), 50, 70);
        Assert.Equal(Year(-76), old.DeathYear);
        Assert.Contains(old.Offices, o => o.Kind == OfficeKind.Ruler && Covers(o, Year(-80)) && Covers(o, Year(-78)));

        // Written twice, he is still one man.
        Assert.Equal(old.Id, Cast(world, "again").Id);
        Assert.Single(world.Figures, f => f.Name == "Tobbin");
    }

    [Fact]
    public void RanksFallOnTheirDatesAndRulersMayRenounce()
    {
        WorldState world = Run(Pack(
            "{'id':'r1','kind':'Ruler','at':-150,'rank':1,'text':'The first.'},"
            + "{'id':'r5','kind':'Ruler','at':-118,'rank':5,'text':'The fifth.'},"
            + "{'id':'r14','kind':'Ruler','at':-45,'rank':14,'text':'The fourteenth.'}",
            people: Elective,
            history: ",'renounce':true"));
        AssertKept(world, "r1", "r5", "r14");

        List<EntityId> order = Realm(world).RulerIds.Distinct().ToList();
        foreach ((int rank, int date) in new[] { (1, -150), (5, -118), (14, -45) })
        {
            Figure ruler = world.Figures[order[rank - 1]];
            Assert.Contains(ruler.Offices, o => o.Kind == OfficeKind.Ruler && Covers(o, Year(date)));
            Assert.Equal(ruler.Id, Cast(world, "r" + rank).Id);
        }

        Assert.Contains(world.Chronicle.Events, e =>
            e.Kind == EventKind.RulerAbdicated && e.Object == Realm(world).Id && !e.Data!.ContainsKey("cause"));
    }

    [Fact]
    public void AReignRunsFromItsFirstYearToItsLast()
    {
        WorldState world = Run(Pack(
            "{'id':'mid','kind':'Ruler','from':-100,'to':-90,'name':'Dunmere','sex':'Female','text':'Dunmere reigned.'},"
            + "{'id':'last','kind':'Ruler','from':-30,'to':0,'dies':0,'name':'Sorrel','sex':'Female','text':'Sorrel reigned.'}",
            people: Elective));
        AssertKept(world, "mid", "last");

        OfficeHolding mid = Assert.Single(Cast(world, "mid").Offices, o => o.Kind == OfficeKind.Ruler);
        Assert.Equal(Year(-100), mid.FromYear);
        Assert.InRange(mid.ToYear!.Value, Year(-90), Year(-89));

        Figure last = Cast(world, "last");
        OfficeHolding held = Assert.Single(last.Offices, o => o.Kind == OfficeKind.Ruler);
        Assert.Equal(Year(-30), held.FromYear);
        Assert.Equal(Years, held.ToYear);
        Assert.Equal(Years, last.DeathYear);

        // The run stops on her death. Nobody the author did not write follows her.
        Assert.True(Realm(world).CurrentRulerId.IsNone);
        Assert.Equal(last.Id, Reigns(world)[^1].Ruler.Id);
    }

    [Fact]
    public void AFigureIsSomeoneAndMayHoldATown()
    {
        WorldState world = Run(Pack(
            "{'id':'town','kind':'TownFounded','at':-110,'name':'Newholt'},"
            + "{'id':'ulv','kind':'Figure','at':-40,'name':'Harrow','sex':'Male','age':50,'office':'Governor','dies':-38,'text':'Harrow opened his door.'},"
            + "{'id':'sig','kind':'Figure','at':-30,'name':'Linnet','sex':'Female','text':'Linnet spoke.'},"
            + "{'id':'crowd','kind':'Figure','at':-20,'text':'A woman without a name.'}"));
        AssertKept(world, "ulv", "sig");
        Assert.Equal(Verdict.Shown, HistoryCheck.Of(world).Single(f => f.Id == "crowd").Verdict);

        Figure governor = Cast(world, "ulv");
        Assert.Equal("Harrow", governor.Name);
        Assert.Equal(Sex.Male, governor.Sex);
        Assert.InRange(governor.AgeIn(Year(-40)), 40, 60);
        Assert.Equal(Year(-38), governor.DeathYear);
        Assert.Contains(governor.Offices, o => o.Kind == OfficeKind.Governor && Covers(o, Year(-40)));

        Figure sigra = Cast(world, "sig");
        Assert.Equal(Sex.Female, sigra.Sex);
        Assert.True(sigra.DeathYear is null || sigra.DeathYear >= Year(-30));
    }

    [Fact]
    public void SomeoneOlderThanTheRealmIsOnlyTold()
    {
        WorldState world = Run(Pack(
            "{'id':'hald','kind':'Figure','at':-120,'name':'Corrin','text':'Corrin said the law.'}",
            people: ",'appears':100"));
        Assert.Equal(Verdict.Shown, HistoryCheck.Of(world).Single(f => f.Id == "hald").Verdict);
        Assert.DoesNotContain(world.Figures, f => f.Name == "Corrin");
    }

    /// <summary>Asked for a name the engine had already given to somebody of its own.</summary>
    [Fact]
    public void AWrittenNameBelongsToOnePerson()
    {
        WorldState plain = Run(Pack(End));
        EntityId culture = Realm(plain).CultureId;
        string taken = plain.Figures.Where(f => f.CultureId == culture).Skip(3).First().Name;

        WorldState world = Run(Pack(
            End + ",{'id':'f','kind':'Figure','at':-20,'name':'" + taken + "','text':'Here is one.'}"));
        Assert.Equal(Cast(world, "f").Id, Assert.Single(world.Figures, f => f.Name == taken).Id);
    }

    [Fact]
    public void AnAdoptionHappensInItsYear()
    {
        WorldState world = Run(Pack(
            "{'id':'ad','kind':'Adoption','at':-80,'text':'An heir was chosen.'}",
            people: ",'succession':'Adoptive'"));
        AssertKept(world, "ad");
        Assert.Contains(world.Chronicle.Events, e =>
            e.Kind == EventKind.HeirAdopted && e.Year == Year(-80)
            && e.Extra!.Contains(Realm(world).Id));
    }

    /// <summary>Each asked of worlds that do break it, or there would be nothing to forbid.</summary>
    [Fact]
    public void WhoMayReignCanBeForbidden()
    {
        var rules = new (string Name, Func<WorldState, int> Broken)[]
        {
            ("Inheritance", Inherited), ("OtherHouse", Foreign), ("MarriedRuler", Married),
        };
        var before = new int[rules.Length];

        foreach (ulong seed in new ulong[] { 42, 7, 99 })
        {
            WorldState plain = Run(Pack(End, people: Elective), seed);
            for (int i = 0; i < rules.Length; i++)
            {
                before[i] += rules[i].Broken(plain);
                WorldState barred = Run(Pack(
                    End + ",{'id':'n','kind':'Never','what':['" + rules[i].Name + "']}", people: Elective), seed);
                Assert.Equal(0, rules[i].Broken(barred));
                AssertKept(barred, "n");
            }
        }

        for (int i = 0; i < rules.Length; i++) Assert.True(before[i] > 0, rules[i].Name + " never happened anyway");
    }

    /// <summary>A people whose losses are final, while a neighbour's may still be found (#229).</summary>
    [Fact]
    public void WhatAPeopleLostCanBeForbiddenToReturn()
    {
        WorldState world = Run(Pack(End + ",{'id':'n','kind':'Never','from':-150,'to':-10,'what':['Recovery']}"));
        AssertKept(world, "n");
        Artifact LostBy(Civilization realm)
        {
            Settlement town = world.Settlements.First(one => one.FoundedBy == realm.Id);
            Artifact crown = Treasures.Create(
                world, town, ArtifactKind.Regalia, EntityId.None, EntityId.None, Year(-60));
            crown.Lose(Year(-50), "abandoned with the town", LossFate.LeftBehind);
            return crown;
        }

        Artifact theirs = LostBy(Realm(world));
        Artifact other = LostBy(world.Civilizations[world.Peoples!.RealmOf("b")]);
        Assert.NotNull(LostThings.Sought(world, other, Year(-40)));
        Assert.Null(LostThings.Sought(world, theirs, Year(-40)));
        Assert.NotNull(LostThings.Sought(world, theirs, Year(-5)));

        // The check reads the chronicle, and must see it when the rule was not obeyed.
        Figure finder = world.Figures.First(one => one.IsAlive && !world.ResidenceOf(one).IsNone);
        LostThings.BringHome(world, LostThings.Sought(other)!, finder, Year(-40));
        AssertKept(world, "n");
        LostThings.BringHome(world, LostThings.Sought(theirs)!, finder, Year(-40));
        Assert.Equal(Verdict.Contradicted, HistoryCheck.Of(world).Single(found => found.Id == "n").Verdict);
    }

    /// <summary>Nobody an author named becomes a legend, and no tale gives a year in such a world (#239).</summary>
    [Fact]
    public void NobodyAnAuthorNamedBecomesALegend()
    {
        WorldState world = Run(Pack(
            "{'id':'old','kind':'Ruler','at':-140,'name':'Tobbin','sex':'Male','age':60,'dies':-136,'text':'Tobbin ruled.'},"
            + End));
        Figure tobbin = Cast(world, "old");
        Settlement town = world.Settlements.First(one => one.IsActive && one.CivilizationId == Realm(world).Id);
        foreach (Artifact work in Shelves.Of(world, town.Id)) work.Lose(Years, "in a fire", LossFate.Destroyed);

        var stranger = new Figure(
            world.Figures.NextId, Realm(world).Id, Realm(world).CultureId, "Marrow", Sex.Female, 1) { DeathYear = 40 };
        world.Figures.Add(stranger);
        var annals = new Artifact(world.Artifacts.NextId, "Annals of Dunmere", ArtifactKind.Tome, town.Id, 45)
        {
            TomeContents = new TomeContents(
                TomeContentKind.Annals, town.Id, EntityId.None,
                new[] { new TomeSection("Entries", "Names.", new[] { tobbin.Id, stranger.Id }) }, 45),
        };
        world.Artifacts.Add(annals);

        List<Legends.Found> found = Enumerable.Range(0, 200)
            .Select(i => Legends.Find(world, town, Years, new Pcg32((ulong)i)))
            .OfType<Legends.Found>()
            .ToList();
        Assert.NotEmpty(found);
        Assert.All(found, one => Assert.Equal(stranger.Id, one.Subject.Id));

        for (int i = 0; i < 200; i++)
        {
            var before = new LifeTold(
                new ToldFact("she founded Harrow", Array.Empty<EntityId>(), 20), null, EntityId.None, null);
            LifeTold told = Legends.Retell(world, town, stranger, before, new Pcg32((ulong)i));
            Assert.Null(told.Turn?.Year);
            Assert.Null(told.Ending?.Year);
            Assert.NotEqual(tobbin.Id, told.CompanionId);
        }

        AssertKept(world, "old");
    }

    private static int Inherited(WorldState world)
    {
        List<EntityId> order = Realm(world).RulerIds.Distinct().ToList();
        int count = 0;
        for (int i = 1; i < order.Count; i++)
        {
            for (int j = 0; j < i; j++)
            {
                if (Succession.AreCloseKin(world, world.Figures[order[i]], world.Figures[order[j]])) count++;
            }
        }

        return count;
    }

    private static int Foreign(WorldState world)
    {
        Civilization realm = Realm(world);
        EntityId house = world.Figures[realm.RulerIds[0]].DynastyId;
        return realm.RulerIds.Distinct().Count(id => world.Figures[id].DynastyId != house);
    }

    private static int Married(WorldState world)
    {
        List<(Figure Ruler, OfficeHolding Office)> reigns = Reigns(world);
        int count = 0;
        foreach (HistoryEvent wedding in world.Chronicle.Events)
        {
            if (wedding.Kind != EventKind.FigureMarried) continue;

            foreach ((Figure ruler, OfficeHolding held) in reigns)
            {
                if (wedding.Subject != ruler.Id && wedding.Object != ruler.Id) continue;

                Figure spouse = world.Figures[wedding.Subject == ruler.Id ? wedding.Object : wedding.Subject];
                bool during = wedding.Year >= held.FromYear && wedding.Year < (held.ToYear ?? int.MaxValue);
                bool already = wedding.Year < held.FromYear
                    && (spouse.DeathYear is null || spouse.DeathYear > held.FromYear);
                if (during || already) count++;
            }
        }

        return count;
    }

    /// <summary>A name is what someone is called. It must not decide what happens to them.</summary>
    [Fact]
    public void ANameChangesNothingButTheName()
    {
        string[] Print(string name) => Run(Pack(
                "{'id':'k','kind':'Ruler','at':-90,'name':'" + name + "','text':'A reign.'},"
                + "{'id':'f','kind':'Figure','at':-50,'name':'" + name + "a','text':'A life.'}"))
            .Chronicle.Events.Select(e => $"{e.Year}/{e.Day}/{e.Kind}/{e.Subject}/{e.Object}/{e.Location}").ToArray();

        Assert.Equal(Print("Tobbinn"), Print("Zyrthemund"));
    }

    [Fact]
    public void TheSamePeopleGiveTheSameWorld()
    {
        string Print() => WorldExporter.Fingerprint(Execute(Pack(
            "{'id':'r1','kind':'Ruler','at':-150,'rank':1,'name':'Marrow','text':'The first.'},"
            + "{'id':'r9','kind':'Ruler','at':-70,'rank':9,'text':'The ninth.'},"
            + "{'id':'f','kind':'Figure','at':-60,'name':'Pellam','text':'A find.'},"
            + "{'id':'n','kind':'Never','what':['Inheritance','MarriedRuler']}",
            people: Elective, history: ",'renounce':true"), seed: 7).ToExport());

        Assert.Equal(Print(), Print());
    }

    [Fact]
    public void TheExampleIsNotContradicted()
    {
        PeoplePack pack = PeoplePack.Load(
            Path.GetFullPath(Path.Combine(EngineSource.Root, "..", "..", "examples", "peoples")));
        WorldState world = HistoryRun.Execute(
            new WorldConfig { Seed = 42, Years = 200, WorldSize = 2048, MapRasterResolution = 32 }
                .WithPeoples(pack),
            peoples: pack).World;
        AssertKept(world);
    }

    [Theory]
    [InlineData("{'id':'f','kind':'Figure','at':-5,'rank':2,'text':'t'}", "'rank' means nothing for Figure")]
    [InlineData(
        "{'id':'f','kind':'Ruler','from':-100,'to':-80,'text':'t'},{'id':'g','kind':'Ruler','from':-90,'to':-70,'text':'t'}",
        "overlaps")]
    [InlineData(
        "{'id':'f','kind':'Ruler','at':-100,'rank':5,'text':'t'},{'id':'g','kind':'Ruler','at':-50,'rank':3,'text':'t'}",
        "rank")]
    [InlineData("{'id':'f','kind':'Ruler','at':-50,'dies':-60,'text':'t'}", "'dies'")]
    [InlineData("{'id':'f','kind':'Adoption','at':-50,'text':'t'}", "Adoptive")]
    public void AMistakeStopsTheRunAndIsNamed(string facts, string expected)
    {
        var fault = Assert.Throws<PeoplePackException>(() => Pack(facts));
        Assert.Contains(expected, fault.Message);
        Assert.Contains("history/a.json", fault.Message);
    }

    [Fact]
    public void MoreReignsThanYearsAreRefused()
    {
        var fault = Assert.Throws<PeoplePackException>(() => Run(Pack(
            "{'id':'f','kind':'Ruler','at':-100,'rank':2,'text':'t'},"
            + "{'id':'g','kind':'Ruler','at':-90,'rank':40,'text':'t'}")));
        Assert.Contains("reigns", fault.Message);
    }
}
