using System.Text.Json;
using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Peoples;
using HistoryEngine.Serialization;
using HistoryEngine.World;
using Xunit;

namespace HistoryEngine.Tests;

/// <summary>Beasts, plants, remedies, daily life and roads: read off a finished world, with words for all of it.</summary>
public sealed class NatureTests
{
    private const WorldFeatures Both = WorldFeatures.Nature | WorldFeatures.Travel;

    private static HistoryRun Run(WorldFeatures features) => HistoryRun.Execute(new WorldConfig
    {
        Seed = 42, Years = 400, WorldSize = 4096, InitialCivilizations = 8, MapRasterResolution = 32, Features = features,
    });

    private static readonly Lazy<HistoryRun> Whole = new(() => Run(Both | WorldFeatures.Herds));

    private static readonly Lazy<WorldExport> Read = new(() => Whole.Value.ToExport());

    private static ExportNature Nature => Read.Value.Features!.Nature!;

    private static ExportTravel Travel => Read.Value.Features!.Travel!;

    [Fact]
    public void TheyChangeNothingButTheirOwnPartOfTheFileAndComeOutTheSameTwice()
    {
        WorldExport plain = Run(WorldFeatures.None).ToExport(), read = Run(Both).ToExport();
        Assert.Equal(
            WorldExporter.Fingerprint(plain),
            WorldExporter.Fingerprint(read with { Meta = plain.Meta, Features = null }));
        Assert.Equal(WorldExporter.Fingerprint(read), WorldExporter.Fingerprint(Run(Both).ToExport()));
    }

    [Fact]
    public void EveryRegionHasWhatItsLandAllows()
    {
        WorldState world = Whole.Value.World;
        Wildlife wild = Wildlife.Of(world);
        foreach (Region region in world.Regions.Where(region => wild.Of(region.Id).Count > 0))
        {
            char letter = char.ToUpperInvariant(Wildlife.LetterOf(region.Biome));
            int band = Wildlife.BandOf(region);
            var here = wild.In(region.Id).ToList();
            Assert.NotEmpty(here);
            Assert.All(here, one => Assert.InRange(band, one.Coldest, one.Warmest));
            foreach (Species always in Wildlife.Catalogue.Where(one => one.Where.Contains(letter) && one.Coldest <= band && band <= one.Warmest))
                Assert.Contains(always, here);
            if (!region.IsCoastal) Assert.DoesNotContain(here, one => one.Name is "whales" or "seals" or "oysters");
        }
    }

    [Theory]
    [InlineData(Biome.Tundra, "whiteBears")]
    [InlineData(Biome.Taiga, "wolves")]
    [InlineData(Biome.TemperateForest, "boars")]
    [InlineData(Biome.Desert, "snakes")]
    [InlineData(Biome.Savanna, "bigCats")]
    [InlineData(Biome.TropicalForest, "apes")]
    [InlineData(Biome.Wetland, "eels")]
    [InlineData(Biome.Alpine, "wildGoats")]
    public void TheBeastsOfTheLegendsLiveWhereTheyAreToldOf(Biome biome, string name)
    {
        char letter = char.ToUpperInvariant(Wildlife.LetterOf(biome));
        Assert.Contains(letter, Wildlife.Catalogue.Single(one => one.Name == name).Where);
    }

    [Fact]
    public void ARemedyIsMadeFromWhatGrowsThereAndIsKeptBySomebodyReal()
    {
        WorldExport world = Read.Value;
        Wildlife wild = Wildlife.Of(Whole.Value.World);
        Assert.NotEmpty(Nature.Remedies);
        foreach (ExportRemedySet set in Nature.Remedies)
        {
            Assert.Equal(Enum.GetValues<Ail>(), set.Cures.Select(one => one.Ail).OrderBy(ail => ail));
            foreach (ExportRemedy one in set.Cures.Where(one => one.Of is not null && one.Of != "bees"))
                Assert.All(set.Regions, id => Assert.Contains(wild.In(id), species => species.Name == one.Of));
            foreach (EntityId id in set.Cures.Where(one => one.KeeperId is not null).Select(one => one.KeeperId!.Value))
            {
                if (id.Kind == EntityKind.Settlement) Assert.Null(world.Settlements.Single(town => town.Id == id).AbandonedYear);
            }
        }
    }

    [Fact]
    public void ATownLivesByTheHerdItKeepsAndSpeaksOfWhatItHas()
    {
        WorldExport world = Read.Value;
        var herds = world.Features!.Herds!.Towns.ToDictionary(one => one.SettlementId, one => one.Beast);
        Assert.Equal(
            world.Settlements.Where(town => town.AbandonedYear is null).Select(town => town.Id),
            Nature.Towns.Select(one => one.Id));
        foreach (ExportTownLife one in Nature.Towns)
        {
            if (herds.TryGetValue(one.Id, out Beast herd)) Assert.Equal(herd, one.Herd);
            Assert.NotNull(one.Poor);
            string needs = DailyLife.Poor.Concat(DailyLife.Rich).Concat(DailyLife.Finery).Where(line => line.Name == one.Poor || line.Name == one.Rich || line.Name == one.Finery)
                .Aggregate(",", (all, line) => all + line.Needs + ",");
            if (needs.Contains(",fish,", StringComparison.Ordinal)) Assert.NotNull(one.Fish);
            if (needs.Contains(",game,", StringComparison.Ordinal)) Assert.NotNull(one.Game);
            if (needs.Contains(",fur,", StringComparison.Ordinal)) Assert.NotNull(one.Fur);
            if (needs.Contains(",dye,", StringComparison.Ordinal)) Assert.NotNull(one.Dye);
        }

        Assert.True(Nature.Towns.Select(one => (one.Poor, one.Rich, one.Dress)).Distinct().Count() > Nature.Towns.Count / 2);
    }

    [Fact]
    public void ARoadTakesTheDaysThatTheEngineChargesItsOwnTravellers()
    {
        WorldState world = Whole.Value.World;
        Assert.Equal(world.ActiveTradeRoutes().Select(route => route.Id).OrderBy(id => id.Index), Travel.Roads.Select(road => road.Id));
        int compared = 0;
        foreach (RoadLeg road in Travel.Roads)
        {
            TradeRoute route = world.TradeRoutes[road.Id];
            if (Itineraries.Find(world, route.SettlementAId, route.SettlementBId, world.EndYear) is not { RouteIds.Count: 1 } way || way.RouteIds[0] != road.Id) continue;
            Assert.Equal(way.OneWayDays, road.Days);
            compared++;
        }

        Assert.True(compared > 10);
    }

    [Fact]
    public void WhatIsMetLiesOnTheWayAndNoHaltTakesTheNameOfATown()
    {
        WorldExport world = Read.Value;
        var towns = world.Settlements.ToDictionary(town => town.Id);
        var names = world.Settlements.Select(town => town.Name).ToHashSet(StringComparer.Ordinal);
        Assert.Contains(Travel.Roads, road => road.Met.Count > 0);
        foreach (RoadLeg road in Travel.Roads)
        {
            Assert.All(road.Met, one => Assert.InRange(one.At + (one.Days ?? 0), 0, road.Days + 1));
            Assert.All(road.Halts, one => Assert.InRange(one.At, 1, road.Days - 1));
            Assert.All(road.Halts, one => Assert.DoesNotContain(one.Name, names));
            Assert.All(road.Met.Where(one => one.Kind == MetKind.Ruin), one => Assert.NotNull(towns[one.Id!.Value].AbandonedYear));

            // One border after another, from the realm of the first town to that of the second.
            TradeRoute route = Whole.Value.World.TradeRoutes[road.Id];
            EntityId? realm = towns[route.SettlementAId].CivilizationId;
            foreach (RoadMeeting border in road.Met.Where(one => one.Kind == MetKind.Border))
            {
                Assert.Equal(realm, border.From);
                realm = border.Id;
            }

            if (road.By != RoadBy.Sea) Assert.Equal(towns[route.SettlementBId].CivilizationId, realm);
        }
    }

    [Theory]
    [InlineData("en")]
    [InlineData("fr")]
    public void EveryNameHasItsWords(string language)
    {
        using JsonDocument file = JsonDocument.Parse(File.ReadAllText(
            Path.Combine(Root(), "viewer", "src", "app", "i18n", "lang", language + ".json")));
        JsonElement words = file.RootElement;
        foreach (Species one in Wildlife.Catalogue)
        {
            Has("nature", "noun", one.Name);
            Has("nature", "kind", one.Kind.ToString());
            Has("nature", "season", one.Season.ToString());
            if (one.Use is { } use) Has("nature", "use", use.ToString());
            if (one.Danger is { } danger) Has("nature", "danger", danger.ToString());
        }

        foreach (var way in Remedies.Ways) Has("nature", "remedy", way.Ail.ToString(), way.Name);
        All<Ail>("nature", "ail");
        All<CureEffect>("nature", "does");
        All<CureKeeper>("nature", "keeper");
        All<WildGroundKind>("nature", "ground");
        All<Crop>("nature", "crop");
        All<Beast>("nature", "herd");
        All<Beast>("nature", "meat");
        All<Fabric>("nature", "fabric");
        All<Drink>("nature", "drink");
        All<Lack>("nature", "lack");
        foreach ((string part, DailyLife.Line[] lines) in new[]
        {
            ("poor", DailyLife.Poor), ("rich", DailyLife.Rich), ("dress", DailyLife.Dress), ("finery", DailyLife.Finery),
            ("house", DailyLife.Houses), ("day", DailyLife.Days),
        })
        {
            foreach (DailyLife.Line line in lines) Has("nature", part, line.Name);
        }

        foreach (string why in new[] { "Poor.Sacked", "Poor.Hungry", "Poor.Empty", "Poor.Held", "Rich.Roads", "Rich.Seat", "Rich.Ore", "Middling.Alone", "Middling.Town", "Middling.Village" })
            Has("nature", "wealth", why.Split('.')[0], why.Split('.')[1]);
        foreach (string sign in Wayfaring.Signs.Concat(Wayfaring.SeaSigns)) Has("travel", "sign", sign);
        foreach (string note in Wayfaring.Notes) Has("travel", "note", note);
        All<MetKind>("travel", "met");
        All<HaltKind>("travel", "halt");
        All<HaltKind>("travel", "plain");
        All<WinterBar>("travel", "winter");
        All<RoadSurface>("travel", "by", "Land");

        void All<T>(params string[] path) where T : struct, Enum
        {
            foreach (T value in Enum.GetValues<T>()) Has(path.Append(value.ToString()).ToArray());
        }

        void Has(params string[] path)
        {
            JsonElement at = words;
            foreach (string step in path)
                Assert.True(at.TryGetProperty(step, out at), $"{language}: {string.Join('.', path)} is missing");
            if (at.ValueKind == JsonValueKind.Object) at = at.GetProperty("0");
            Assert.False(string.IsNullOrWhiteSpace(at.GetString()));
        }
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void NothingIsMadeUpOfAWrittenPeopleUnlessTheirAuthorAsksForIt(bool free)
    {
        string folder = Directory.CreateTempSubdirectory("historia-nature-").FullName;
        try
        {
            File.WriteAllText(Path.Combine(folder, PeoplePack.FileName), """
                {"format":1,"peoples":[
                  {"id":"a","name":"Aans","capital":"Aanholt","homeland":{"x":900,"z":1000}},
                  {"id":"b","name":"Bens","homeland":{"x":1300,"z":1000}}]}
                """);
            string history = Path.Combine(folder, AuthoredHistory.FolderName);
            Directory.CreateDirectory(history);
            File.WriteAllText(Path.Combine(history, "a.json"),
                """{"people":"a","facts":[{"id":"x","kind":"Text","at":0,"text":"The end."}]}""");
            PeoplePack pack = PeoplePack.Load(folder);
            HistoryRun run = HistoryRun.Execute(
                new WorldConfig
                {
                    Seed = 42, Years = 250, WorldSize = 2048, MapRasterResolution = 32, Features = free ? Both | WorldFeatures.FreePeoples : Both,
                }.WithPeoples(pack),
                peoples: pack);
            WorldState world = run.World;
            EntityId aans = world.Peoples!.RealmOf("a");
            Assert.True(world.Peoples.IsWritten(aans));
            ExportFeatures made = run.ToExport().Features!;
            var towns = world.Settlements.Where(town => town.CivilizationId == aans && town.IsActive).Select(town => town.Id).ToHashSet();
            Assert.NotEmpty(towns);

            // What the land and the records say is there either way.
            var lives = made.Nature!.Towns.Where(one => towns.Contains(one.Id)).ToList();
            Assert.Equal(towns.Count, lives.Count);
            Assert.All(world.Regions.Where(region => region.Owner == aans), region =>
                Assert.Contains(made.Nature.Countries, one => one.Regions.Contains(region.Id.Index)));

            Assert.All(lives, one => Assert.Equal(free, one.Poor is not null));
            Assert.All(lives, one => Assert.Equal(free, one.House is not null));
            Assert.Equal(free, made.Nature.Remedies.Any(one => one.RealmId == aans));
            Assert.Equal(!free, made.Travel!.Unsaid.Contains(aans));
            if (!free) Assert.DoesNotContain(made.Travel.Towns, one => towns.Contains(one.Id) && one.Inns.Count > 0);
        }
        finally
        {
            Directory.Delete(folder, recursive: true);
        }
    }

    private static string Root()
    {
        string? at = AppContext.BaseDirectory;
        while (at is not null && !Directory.Exists(Path.Combine(at, "viewer", "src"))) at = Path.GetDirectoryName(at);
        return at ?? throw new DirectoryNotFoundException("The repository was not found above the tests.");
    }
}
