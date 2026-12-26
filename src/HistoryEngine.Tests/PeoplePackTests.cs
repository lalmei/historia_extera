using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Naming;
using HistoryEngine.Peoples;
using HistoryEngine.Serialization;
using HistoryEngine.World;
using Xunit;

namespace HistoryEngine.Tests;

/// <summary>Peoples written down by an author, read from a folder and seated in a world.</summary>
public sealed class PeoplePackTests : IDisposable
{
    private readonly string _folder =
        Directory.CreateTempSubdirectory("historia-peoples-").FullName;

    public void Dispose() => Directory.Delete(_folder, recursive: true);

    private static string Example =>
        Path.GetFullPath(Path.Combine(EngineSource.Root, "..", "..", "examples", "peoples"));

    private PeoplePack Pack(string json)
    {
        File.WriteAllText(Path.Combine(_folder, PeoplePack.FileName), json);
        return PeoplePack.Load(_folder);
    }

    private PeoplePack One(string fields) =>
        Pack("{\"format\":1,\"peoples\":[{\"id\":\"a\",\"name\":\"Aans\"" + fields + "}]}");

    private static HistoryRun Run(PeoplePack pack, ulong seed = 42, int years = 90) =>
        HistoryRun.Execute(
            new WorldConfig { Seed = seed, Years = years, WorldSize = 2048, MapRasterResolution = 32 }
                .WithPeoples(pack),
            peoples: pack);

    [Fact]
    public void TheExampleIsSeatedAsWritten()
    {
        HistoryRun run = Run(PeoplePack.Load(Example));
        WorldState world = run.World;

        Civilization lamps = world.Civilizations[world.Peoples!.RealmOf("lampfolk")];
        Culture culture = world.CultureOf(lamps);

        Assert.Equal("Lampfolk", lamps.Name);
        Assert.Equal(GovernmentForm.Monarchy, culture.Government);
        Assert.Equal(SuccessionLaw.Elective, culture.Succession);
        Assert.Equal("Lampwarden", culture.RulerTitle);
        Assert.Equal("Beacon-captain", culture.RankTitle(MilitaryRank.Commander));
        Assert.Equal("Marshal", culture.TitleFor(OfficeKind.Marshal, Sex.Male));
        Assert.Equal(0.8, culture.Values.Piety);

        Assert.Equal("Firstlight", world.Settlements[lamps.SettlementIds[0]].Name);
        Assert.Equal("Orrel", world.Dynasties[world.Figures[lamps.RulerIds[0]].DynastyId].Name);
        Assert.Equal("The Long Lamp", world.Religions[0].Name);
        Assert.Equal(DeityStructure.Polytheistic, world.Religions[0].Character.Deity);

        // The second town takes the first listed place, and people come from the list as written.
        // Wickstead is not one of them: its history founds it.
        Settlement? second = lamps.SettlementIds.Skip(1).Select(id => world.Settlements[id])
            .FirstOrDefault(town => town.Name != "Wickstead");
        if (second is not null) Assert.Equal("Greywick", second.Name);
    }

    [Fact]
    public void ALatePeopleAppearsInItsYearOnLandKeptForIt()
    {
        PeoplePack pack = PeoplePack.Load(Example);
        WorldState world = Run(pack).World;

        Civilization late = world.Civilizations[world.Peoples!.RealmOf("reedmen")];
        Assert.Equal(world.EndYear - 60 + 1, late.FoundedYear);

        // Nobody had claimed the ground before them.
        EntityId home = late.TerritoryRegionIds[0];
        HistoryEvent first = world.Chronicle.Events.First(
            e => e.Kind == EventKind.RegionClaimed && e.Subject == home);
        Assert.Equal(late.Id, first.Object);
    }

    [Theory]
    [InlineData("Steppe", "Savanna")]
    [InlineData("Savanna", "Steppe")]
    public void TheFirstClimateListedIsPreferred(string first, string second)
    {
        WorldState world = HistoryRun.Execute(
            new WorldConfig { Seed = 42, Years = 1, MapRasterResolution = 32 }
                .WithPeoples(One($",\"homeland\":{{\"biomes\":[\"{first}\",\"{second}\"]}}")),
            peoples: One($",\"homeland\":{{\"biomes\":[\"{first}\",\"{second}\"]}}")).World;

        Region home = world.Regions[world.Civilizations[0].TerritoryRegionIds[0]];
        Assert.Equal(first, home.Biome.ToString());
    }

    [Fact]
    public void ListedNamesAreUsedAsWritten()
    {
        WorldState world = Run(PeoplePack.Load(Example)).World;
        var listed = PeoplePack.Load(Example).Peoples[0].Corpus!;
        EntityId lamps = world.Civilizations[world.Peoples!.RealmOf("lampfolk")].CultureId;

        Assert.Contains(world.Figures, f => f.CultureId == lamps && listed.Given.Contains(f.Name));
    }

    /// <summary>However short the list, nobody is given a name its author did not write.</summary>
    [Fact]
    public void AListOnlyLanguageNeverInventsAPerson()
    {
        NameCorpus corpus = NameCorpus.Parse("short", "[given]\nTobbin\nQuell\n[given.female]\nMarrow\nTobbin\n[place]\nFirstlight\n");
        NamingLanguage Taught(bool topUp) =>
            NamingLanguage.Authored(7, new[] { (corpus, 1) }, listed: true, topUp);

        Assert.Equal(corpus.GivenMale, Taught(topUp: false).Stock(Sex.Male));
        Assert.Equal(corpus.GivenFemale, Taught(topUp: false).Stock(Sex.Female));
        Assert.Equal(corpus.GivenMale, Taught(topUp: true).Stock(Sex.Male).Take(2));
    }

    [Fact]
    public void TheSamePackGivesTheSameHistory()
    {
        PeoplePack pack = PeoplePack.Load(Example);
        Assert.Equal(
            WorldExporter.Fingerprint(Run(pack, years: 40).ToExport()),
            WorldExporter.Fingerprint(Run(PeoplePack.Load(Example), years: 40).ToExport()));
    }

    /// <summary>Writing one field must not reshuffle the ones left to chance.</summary>
    [Fact]
    public void AnAuthoredFieldLeavesTheOthersAsRolled()
    {
        Culture bare = Run(One(""), years: 1).World.Cultures[0];
        Culture pious = Run(One(",\"values\":{\"piety\":0.5}"), years: 1).World.Cultures[0];

        Assert.Equal(0.5, pious.Values.Piety);
        Assert.Equal(bare.Values with { Piety = 0.5 }, pious.Values);
        Assert.Equal(bare.Government, pious.Government);
    }

    [Fact]
    public void RolledPeoplesJoinOnlyWhenAsked()
    {
        PeoplePack pack = Pack(
            "{\"format\":1,\"others\":2,\"peoples\":[{\"id\":\"a\",\"name\":\"Aans\"}]}");
        WorldState world = Run(pack, years: 1).World;

        Assert.Equal(3, world.Civilizations.Count);
        Assert.Single(world.Civilizations, c => c.Name == "Aans");
        Assert.Single(Run(One(""), years: 1).World.Civilizations);
    }

    [Fact]
    public void ThePackIsPartOfTheWorldsIdentity()
    {
        var bare = new WorldConfig { InitialCivilizations = 1 };
        WorldConfig one = bare.WithPeoples(One(""));
        WorldConfig other = bare.WithPeoples(One(",\"note\":\"x\""));

        Assert.NotEqual(bare.ConfigHash, one.ConfigHash);
        Assert.NotEqual(one.ConfigHash, other.ConfigHash);

        // A config that names no pack may not be handed one, or its hash would lie.
        Assert.Throws<InvalidOperationException>(() => HistoryRun.Execute(bare, peoples: One("")));
    }

    [Fact]
    public void LineEndingsDoNotMakeADifferentPack()
    {
        const string Json = "{\n\"format\":1,\n\"peoples\":[{\"id\":\"a\",\"name\":\"Aans\"}]\n}";
        Assert.Equal(Pack(Json).Digest, Pack("\uFEFF" + Json.Replace("\n", "\r\n")).Digest);
    }

    [Theory]
    [InlineData(",\"valuess\":{}", "valuess")]
    [InlineData(",\"values\":{\"piety\":2}", "values.piety")]
    [InlineData(",\"values\":{\"pity\":0.2}", "pity")]
    [InlineData(",\"government\":\"Empire\"", "government")]
    [InlineData(",\"homeland\":{\"biomes\":[\"Ocean\"]}", "homeland.biomes")]
    [InlineData(",\"homeland\":{\"x\":4}", "homeland")]
    [InlineData(",\"homeland\":{\"latitude\":[0.6,0.2]}", "homeland.latitude")]
    [InlineData(",\"language\":{\"names\":\"none.txt\"}", "language.names")]
    [InlineData(",\"language\":{\"names\":\"../none.txt\"}", "outside the pack")]
    [InlineData(",\"language\":{\"blend\":[\"elvish\"]}", "elvish")]
    [InlineData(",\"titles\":{\"king\":\"X\"}", "king")]
    [InlineData(",\"appears\":0", "appears")]
    public void AMistakeIsRefusedAndNamed(string fields, string named)
    {
        var error = Assert.Throws<PeoplePackException>(() => One(fields));
        Assert.Contains(named, error.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void AnAdoptiveRealmPassesToTheAdoptedHeirAndQuarrelsWithoutOne()
    {
        WorldState world = Run(One(",\"government\":\"Monarchy\",\"succession\":\"Adoptive\""), years: 400).World;

        var heirs = new List<(EntityId Heir, EntityId By)>();
        int inherited = 0;
        int unnamed = 0;

        foreach (HistoryEvent entry in world.Chronicle.Events)
        {
            if (entry.Kind == EventKind.HeirAdopted)
            {
                Figure ruler = world.Figures[entry.Subject];
                Figure heir = world.Figures[entry.Object];
                Assert.True(heir.BirthYear > ruler.BirthYear);
                Assert.True(heir.AgeIn(entry.Year) >= Succession.MajorityAge);
                heirs.Add((heir.Id, ruler.Id));
            }

            if (entry.Kind != EventKind.RulerCrowned || entry.Data?["claim"] is not { } claim) continue;
            if (claim == "as the adopted heir")
            {
                inherited++;
                Assert.Contains(heirs, pair => pair.Heir == entry.Subject);
            }

            // Nobody named means a quarrel, unless there was only one person to crown.
            if (claim == "though no heir had been adopted") unnamed++;
        }

        Assert.True(inherited > 0, "No adopted heir ever took the throne.");
        Assert.Equal(0, unnamed);

        // On one house's roll and no other, so no house outlives its people.
        foreach ((EntityId heir, _) in heirs)
        {
            int rolls = 0;
            foreach (Dynasty house in world.Dynasties)
            {
                if (house.MemberIds.Contains(heir)) rolls++;
            }

            Assert.Equal(1, rolls);
        }
    }

    [Fact]
    public void ATermOfOfficeCanBeWrittenDown()
    {
        WorldState world = Run(One(",\"government\":\"Republic\",\"termYears\":5")).World;

        Assert.Equal(5, world.Cultures[0].TermYears);
        Assert.Contains(world.Chronicle.Events,
            entry => entry.Kind == EventKind.RulerTermEnded && entry.Data!["years"] == "5 years");
        Assert.Throws<PeoplePackException>(() => One(",\"termYears\":-1"));
    }

    [Fact]
    public void APeopleSettlesTheClimateItLooksForFirst()
    {
        PeoplePack wants = One(",\"homeland\":{\"biomes\":[\"Steppe\"]}");
        WorldState world = Run(wants, years: 200).World;
        Civilization realm = world.Civilizations[world.Peoples!.RealmOf("a")];

        int alike = 0;
        foreach (EntityId id in realm.TerritoryRegionIds)
        {
            if (world.Regions[id].Biome == Biome.Steppe) alike++;
        }

        Assert.True(realm.TerritoryRegionIds.Count > 3);
        Assert.True(
            alike * 2 > realm.TerritoryRegionIds.Count,
            $"{alike} of {realm.TerritoryRegionIds.Count} regions are steppe.");
    }

    [Fact]
    public void ARelationMustJoinTwoPeoplesOfThePack()
    {
        Assert.Throws<PeoplePackException>(() => Pack(
            "{\"format\":1,\"peoples\":[{\"id\":\"a\",\"name\":\"Aans\"}]," +
            "\"relations\":[{\"from\":\"a\",\"to\":\"b\",\"opinion\":0}]}"));
    }

    [Fact]
    public void ASheetTakesThePlaceOfWhatThePackSaysOrAddsAPeople()
    {
        string before = One(",\"capital\":\"Old\",\"note\":\"gone\"").Digest;
        string file = Path.Combine(_folder, "a" + PeoplePack.SheetEnding);
        File.WriteAllText(file, """{"id":"a","name":"Tobbin","capital":"New"}""");
        File.WriteAllText(Path.Combine(_folder, "b" + PeoplePack.SheetEnding), """{"id":"b","name":"Marrow"}""");

        PeoplePack pack = PeoplePack.Load(_folder);
        Assert.NotEqual(before, pack.Digest);
        Assert.Equal(new[] { "a", "b" }, pack.Peoples.Select(people => people.Id));
        Assert.Equal(("Tobbin", "New", null), (pack.Peoples[0].Name, pack.Peoples[0].Capital, pack.Peoples[0].Note));

        File.WriteAllText(file, """{"id":"c","name":"Quell"}""");
        Assert.Contains("'id' must be 'a'", Assert.Throws<PeoplePackException>(() => PeoplePack.Load(_folder)).Message);
        File.WriteAllText(file, """{"id":"a","name":"Tobbin","captial":"New"}""");
        Assert.Contains("captial", Assert.Throws<PeoplePackException>(() => PeoplePack.Load(_folder)).Message);

        File.Delete(file);
        File.Delete(Path.Combine(_folder, "b" + PeoplePack.SheetEnding));
        Assert.Equal(before, PeoplePack.Load(_folder).Digest);
    }
}
