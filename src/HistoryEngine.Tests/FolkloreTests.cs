using System.Text.Json;
using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Peoples;
using HistoryEngine.Serialization;
using HistoryEngine.World;
using Xunit;

namespace HistoryEngine.Tests;

/// <summary>The legends of a world: a fact under each, words for all of them, and nothing an author wrote.</summary>
public sealed class FolkloreTests
{
    private static HistoryRun Run(WorldFeatures features) => HistoryRun.Execute(new WorldConfig
    {
        Seed = 42, Years = 400, WorldSize = 4096, InitialCivilizations = 8, MapRasterResolution = 32, Features = features,
    });

    private static readonly Lazy<WorldExport> Told = new(() => Run(WorldFeatures.Legends).ToExport());

    private static IReadOnlyList<ExportLegend> Legends => Told.Value.Features!.Legends!.All;

    [Fact]
    public void TheyChangeNothingButTheirOwnPartOfTheFile()
    {
        WorldExport plain = Run(WorldFeatures.None).ToExport();
        Assert.Equal(
            WorldExporter.Fingerprint(plain),
            WorldExporter.Fingerprint(Told.Value with { Meta = plain.Meta, Features = null }));
    }

    [Fact]
    public void EachKindIsToldAndRestsOnAnEarlierFact()
    {
        WorldExport world = Told.Value;
        Assert.Equal(Enum.GetValues<FolktaleKind>(), Legends.Select(one => one.Kind).Distinct().OrderBy(kind => kind));
        foreach (ExportLegend one in Legends)
        {
            Assert.InRange(one.Tellings.Count, 1, 4);
            Assert.Equal(one.Tellings.Count, one.Tellings.Select(told => told.TellerId).Distinct().Count());
            Assert.All(one.EventIds, id => Assert.True(world.Events[id].Year <= one.AboutYear));
            if (one.Kind != FolktaleKind.LostThing) Assert.NotEmpty(one.EventIds);

            ExportTelling? before = null;
            foreach (ExportTelling told in one.Tellings)
            {
                var teller = world.Settlements.Single(town => town.Id == told.TellerId);
                Assert.InRange(told.Year, teller.FoundedYear, teller.AbandonedYear ?? world.Meta.EndYear);
                if (told.BookId is null) Assert.True(told.Year >= one.AboutYear + 50);
                if (before is not null)
                {
                    Assert.True(told.Year > before.Year);
                    Assert.True((told.Said ?? 0) >= (before.Said ?? 0));
                    Assert.NotEqual((before.Reason, before.Marvel, before.Custom), (told.Reason, told.Marvel, told.Custom));
                }

                before = told;
            }
        }
    }

    [Fact]
    public void NobodyTellsOfATownUnderTheirsBeforeItWasBuilt()
    {
        foreach (ExportLegend one in Legends.Where(one => one.Kind == FolktaleKind.Ruin))
        {
            bool under = one.WhoId is not null;
            Assert.All(one.Tellings, told => Assert.Equal(under, told.Marvel.StartsWith("Under", StringComparison.Ordinal)));
            Assert.All(one.Tellings, told => Assert.Equal(under, told.Custom.StartsWith("Under", StringComparison.Ordinal)));
            if (under) Assert.True(one.Tellings[0].Year > Told.Value.Settlements.Single(town => town.Id == one.WhoId).FoundedYear);
        }
    }

    [Theory]
    [InlineData("en")]
    [InlineData("fr")]
    public void EveryNameHasItsWords(string language)
    {
        using JsonDocument file = JsonDocument.Parse(File.ReadAllText(
            Path.Combine(Root(), "viewer", "src", "app", "i18n", "lang", language + ".json")));
        JsonElement words = file.RootElement.GetProperty("folklore");
        foreach (FolktaleKind kind in Enum.GetValues<FolktaleKind>())
        {
            bool town = kind is FolktaleKind.Ruin or FolktaleKind.Disaster;
            foreach (string name in Folklore.Reasons[(int)kind].Concat(town ? Folklore.OwnReasons : Array.Empty<string>()))
                Has("reason", town ? "Town" : kind.ToString(), name);
            foreach (string name in Folklore.Marvels[(int)kind].Concat(kind == FolktaleKind.Ruin ? Folklore.UnderMarvels : Array.Empty<string>()))
            {
                Has("marvel", kind.ToString(), name);
                Has("title", kind.ToString(), name);
            }

            foreach (string name in Folklore.Customs[(int)kind].Concat(kind == FolktaleKind.Ruin ? Folklore.UnderCustoms : Array.Empty<string>()))
                Has("custom", kind.ToString(), name);
        }

        foreach (ExportLegend one in Legends)
        {
            Has("core", one.Kind.ToString(), one.Fact);
            if (one.Beast is not null) Has("beast", one.Beast);
        }

        void Has(params string[] path)
        {
            JsonElement at = words;
            foreach (string step in path)
                Assert.True(at.TryGetProperty(step, out at), $"{language}: {string.Join('.', path)} is missing");
            // A line told often has several ways to say it, numbered.
            if (at.ValueKind == JsonValueKind.Object) at = at.GetProperty("0");
            Assert.False(string.IsNullOrWhiteSpace(at.GetString()));
        }
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void WhatAnAuthorWroteIsLeftAloneUnlessTheyAskForIt(bool free)
    {
        string folder = Directory.CreateTempSubdirectory("historia-folklore-").FullName;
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
            WorldState world = HistoryRun.Execute(
                new WorldConfig
                {
                    Seed = 42, Years = 250, WorldSize = 2048, MapRasterResolution = 32,
                    Features = free ? WorldFeatures.Legends | WorldFeatures.FreeLegends : WorldFeatures.Legends,
                }.WithPeoples(pack),
                peoples: pack).World;

            EntityId aans = world.Peoples!.RealmOf("a");
            Assert.True(world.Peoples.IsWritten(aans));
            bool named = Folklore.Of(world).Any(tale =>
                tale.SubjectId == aans || Of(tale.PlaceId) || (tale.SubjectId.Kind == EntityKind.Figure && world.Figures[tale.SubjectId].CivilizationId == aans)
                || tale.Tellings.Any(told => told.FoeId == aans || Of(told.TellerId)));
            Assert.Equal(free, named);

            bool Of(EntityId town) => world.Settlements[town].CivilizationId == aans || world.Settlements[town].FoundedBy == aans;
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
