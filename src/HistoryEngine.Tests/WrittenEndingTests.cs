using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Peoples;
using HistoryEngine.Serialization;
using HistoryEngine.World;
using Xunit;

namespace HistoryEngine.Tests;

/// <summary>A faith in its author's words, and the day an author ends the world.</summary>
public sealed class WrittenEndingTests : IDisposable
{
    private const int Years = 150;

    private const string Faith =
        ",'faith':{'name':'The Kept Lamp','only':true,'priests':false,"
        + "'gods':[{'name':'Tobbin','title':'the Keeper','text':'He holds the lamp.'}],"
        + "'beliefs':[{'title':'The lamp','text':'It is never put out.'},{'title':'The dead','text':'They are given light.'}],"
        + "'places':[{'kind':'Sanctuary','name':'Lamp of {town}','outside':true,'text':'A lamp on a post.'},"
        + "{'kind':'Temple','name':'The Great Lamp','at':'Aanholt','since':-60}]}";

    private const string Ending = ",'ending':{'name':'The Long Quiet','text':'The bells stopped.'}";

    private readonly string _folder = Directory.CreateTempSubdirectory("historia-ending-").FullName;

    public void Dispose() => Directory.Delete(_folder, recursive: true);

    private PeoplePack Pack(string people = "", string ending = "", string facts = "", int others = 2)
    {
        File.WriteAllText(Path.Combine(_folder, PeoplePack.FileName), Json(
            "{'format':1,'others':" + others + ending + ",'peoples':["
            + "{'id':'a','name':'Aans','capital':'Aanholt','homeland':{'x':900,'z':1000}" + people + "},"
            + "{'id':'b','name':'Bens','homeland':{'x':1300,'z':1000}}]}"));
        string folder = Path.Combine(_folder, AuthoredHistory.FolderName);
        Directory.CreateDirectory(folder);
        File.WriteAllText(Path.Combine(folder, "a.json"), Json("{'people':'a','facts':[" + facts + "]}"));
        return PeoplePack.Load(_folder);
    }

    private static string Json(string text) => text.Replace('\'', '"');

    private static WorldState Run(PeoplePack pack, ulong seed = 42) => HistoryRun.Execute(
        new WorldConfig { Seed = seed, Years = Years, WorldSize = 2048, MapRasterResolution = 32 }.WithPeoples(pack),
        peoples: pack).World;

    private static Civilization Realm(WorldState world) => world.Civilizations[world.Peoples!.RealmOf("a")];

    [Theory]
    [InlineData(42UL)]
    [InlineData(7UL)]
    public void AnOnlyFaithIsHeldByItsPeopleAndNobodyElse(ulong seed)
    {
        WorldState world = Run(Pack(Faith), seed);
        Civilization realm = Realm(world);
        Religion faith = world.Religions.Single(one => one.Name == "The Kept Lamp");

        Assert.Equal(faith.Id, realm.StateReligionId);
        Assert.DoesNotContain(world.Religions, one => one.ParentId == faith.Id);
        Assert.All(world.ActiveSettlementsOf(realm), town => Assert.Equal(faith.Id, town.ReligionId));
        Assert.All(world.Civilizations.Where(one => one.CultureId != realm.CultureId),
            one => Assert.NotEqual(faith.Id, one.StateReligionId));
        Assert.All(world.Figures.Where(one => one.CultureId == realm.CultureId), one => Assert.Equal(faith.Id, one.ReligionId));
    }

    [Fact]
    public void AFaithWithoutPriestsHasNone()
    {
        WorldState world = Run(Pack(Faith));
        Religion faith = world.Religions.Single(one => one.Name == "The Kept Lamp");

        Assert.DoesNotContain(world.Figures, one => one.ReligionId == faith.Id && one.Occupation == Occupation.Clergy);
        Assert.DoesNotContain(world.Figures, one => one.Offices.Exists(
            held => held.Kind == OfficeKind.HighPriest && held.CivilizationId == Realm(world).Id));
    }

    [Fact]
    public void TheHolyPlacesAreTheOnesWritten()
    {
        WorldState world = Run(Pack(Faith));
        Religion faith = world.Religions.Single(one => one.Name == "The Kept Lamp");
        List<HolySite> sites = world.HolySites.Where(site => site.ReligionId == faith.Id).ToList();

        HolySite great = Assert.Single(sites, site => site.Name == "The Great Lamp");
        Assert.Equal(Years - 59, great.FoundedYear);
        Assert.Equal(Realm(world).CapitalId, great.SettlementId);
        Assert.Contains(sites, site => site.Name == "Lamp of Aanholt" && site.Description.Dedication == "A lamp on a post.");
        Assert.All(sites, site => Assert.True(site.Description.ByAuthor));
        Assert.Equal(sites.Count, sites.Select(site => site.Name).Distinct().Count());
    }

    [Fact]
    public void BooksOfTheFaithQuoteItsAuthor()
    {
        WorldState world = Run(Pack(Faith));
        Religion faith = world.Religions.Single(one => one.Name == "The Kept Lamp");
        string[] said = [.. new[] { Tomes.ReligiousRite(world, faith, Years), Tomes.ReligiousTeaching(world, faith, Years) }
            .Select(book => book.Sections[^1].Text).Order(StringComparer.Ordinal)];
        Assert.Equal(["It is never put out.", "They are given light."], said);
        Assert.Equal("Tobbin, the Keeper.", Tomes.ReligiousRite(world, faith, Years).Sections[0].Text);
    }

    [Fact]
    public void NoTownOutlastsTheLastDayAndNearlyNobodyDoes()
    {
        WorldState world = Run(Pack(ending: Ending));
        Assert.DoesNotContain(world.Settlements, town => town.IsActive);
        Assert.DoesNotContain(world.TradeRoutes, route => route.IsActive);
        Assert.DoesNotContain(world.Artifacts, thing => thing.IsExtant);
        Assert.DoesNotContain(world.HousesOfLetters, house => house.IsStanding);
        Assert.Single(world.Chronicle.Events, one => one.Kind == EventKind.WorldEnded);

        List<Figure> dead = world.Figures.Where(one => one.DeathCause == DeathCause.WorldEnded).ToList();
        List<Figure> left = world.Figures.Where(one => one.IsAlive).ToList();
        Assert.All(dead, one => Assert.Equal((world.EndYear, "The Long Quiet"), (one.DeathYear!.Value, one.DeathDetail)));
        Assert.All(left, one => Assert.Equal(FigureFate.AtSea, one.Fate));
        Assert.All(left, one => Assert.True(one.CurrentLetters?.HouseId.IsNone ?? true));
        Assert.True(dead.Count > left.Count * 2, $"{dead.Count} died, {left.Count} did not");

        // It is the end of everything, not the fall of this realm or that.
        Assert.True(Realm(world).IsActive);
        Assert.DoesNotContain(HistoryCheck.Of(world), one => one.Verdict == Verdict.Contradicted);
    }

    [Fact]
    public void TheAuthorDecidesWhoComesOutOfIt()
    {
        WorldState world = Run(Pack(ending: Ending, facts:
            "{'id':'m','kind':'Figure','at':-5,'name':'Marrow','text':'Marrow was there.','age':30,'fate':'Survived'},"
            + "{'id':'q','kind':'Figure','at':-5,'name':'Quell','text':'Quell was there.','age':40,'fate':'Unknown'},"
            + "{'id':'c','kind':'Figure','at':-5,'name':'Corrin','text':'Corrin was there.','age':60,'dies':0}"));

        Figure Named(string name) => world.Figures.Single(one => one.Name == name);
        Assert.Equal(FigureFate.Survived, Named("Marrow").Fate);
        Assert.Equal(FigureFate.Unknown, Named("Quell").Fate);
        Assert.Equal(DeathCause.WorldEnded, Named("Corrin").DeathCause);
        Assert.DoesNotContain(HistoryCheck.Of(world), one => one.Verdict == Verdict.Contradicted);
    }

    [Fact]
    public void TheYearsBeforeTheLastDayAreTheSameWithoutIt()
    {
        WorldState with = Run(Pack(ending: Ending));
        WorldState without = Run(Pack());
        static string[] Lines(WorldState world) => world.Chronicle.Events
            .Where(one => one.Year < world.EndYear).Select(one => $"{one.Year} {one.Kind} {one.Subject}").ToArray();
        Assert.Equal(Lines(without), Lines(with));
    }

    [Fact]
    public void DailyLifeAndTravelDescribeTheEveOfTheLastDay()
    {
        PeoplePack pack = Pack(ending: Ending);
        WorldState world = HistoryRun.Execute(
            new WorldConfig
            {
                Seed = 42, Years = Years, WorldSize = 2048, MapRasterResolution = 32,
                Features = WorldFeatures.Nature | WorldFeatures.Travel | WorldFeatures.FreePeoples,
            }.WithPeoples(pack),
            peoples: pack).World;
        List<EntityId> eve = world.Settlements.Where(town => town.EndedWithWorld).Select(town => town.Id).ToList();

        Assert.NotEmpty(eve);
        Assert.All(world.Settlements, town => Assert.False(town.IsActive));
        ExportNature nature = ExportNature.Of(world)!;
        Assert.Equal(eve, nature.Towns.Select(town => town.Id));
        Assert.NotEmpty(nature.Remedies);

        List<EntityId> used = world.TradeRoutes.Where(route => route.StoodToTheEnd).Select(route => route.Id).ToList();
        Assert.NotEmpty(used);
        ExportTravel travel = ExportTravel.Of(world)!;
        Assert.Equal(used, travel.Roads.Select(road => road.Id));
        Assert.All(travel.Towns, town => Assert.Contains(town.Id, eve));
        Assert.Contains(travel.Towns, town => town.Inns.Count > 0);
    }

    [Fact]
    public void TheCapitalIsKnownForWhatItsAuthorSays()
    {
        WorldState world = Run(Pack(",'capitalKnownFor':'Crafts'"));
        Assert.Equal(SettlementSpecialization.Crafts, world.Settlements.Single(town => town.Name == "Aanholt").Specialization);
    }

    [Theory]
    [InlineData("", false)]
    [InlineData(",'way':'Settled'", false)]
    [InlineData(",'way':'Herding'", true)]
    [InlineData(",'way':'Caravans'", true)]
    [InlineData(",'way':'Ice'", true)]
    public void AWrittenPeopleFollowsItsHerdsOnlyWhenItsAuthorSaysSo(string way, bool herds)
    {
        WorldState world = HistoryRun.Execute(
            new WorldConfig { Seed = 42, Years = 60, WorldSize = 2048, MapRasterResolution = 32, Features = WorldFeatures.Nomads }.WithPeoples(Pack(way)),
            peoples: Pack(way)).World;
        Settlement capital = world.Settlements.Single(town => town.Name == "Aanholt");
        Assert.Equal(herds, world.Features.Nomads!.Camps.ContainsKey(capital.Id));
    }

    [Fact]
    public void AThroneThatPassesOutsideTheBloodKeepsTheFirstHouse()
    {
        WorldState world = Run(Pack(
            ",'houses':['Dunmere','Harrow'],'government':'Monarchy','succession':'Elective'",
            facts: "{'id':'n','kind':'Never','what':['Inheritance']}"));
        Civilization realm = Realm(world);
        Assert.Equal(world.Figures[realm.RulerIds[0]].DynastyId, realm.RulingDynastyId);
    }

    [Theory]
    [InlineData("", ",'ending':{'name':'','text':'x'}", "", "ending")]
    [InlineData("", ",'ending':{'name':'x','text':'x','atSea':2}", "", "atSea")]
    [InlineData("", "", "{'id':'m','kind':'Figure','at':-5,'name':'Marrow','text':'Marrow was there.','fate':'Survived'}", "ending")]
    [InlineData("", Ending, "{'id':'m','kind':'Figure','at':-5,'name':'Marrow','text':'Marrow was there.','fate':'Survived','dies':0}", "not both")]
    [InlineData(",'faith':{'places':[{'kind':'Temple','name':'The Lamp'}]}", "", "", "faith.places")]
    [InlineData(",'faith':{'gods':[{'title':'x'}]}", "", "", "faith.gods")]
    [InlineData(",'faith':{'gods':[{'name':'x','sex':'y'}]}", "", "", "sex")]
    public void AMistakeIsNamed(string people, string ending, string facts, string expected)
    {
        PeoplePackException thrown = Assert.Throws<PeoplePackException>(() => Pack(people, ending, facts));
        Assert.Contains(expected, thrown.Message);
    }
}
