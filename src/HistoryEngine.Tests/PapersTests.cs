using System.Text.Json;
using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Peoples;
using HistoryEngine.Serialization;
using HistoryEngine.World;
using Xunit;

namespace HistoryEngine.Tests;

/// <summary>The papers of a world: something that happened under each, words for all of them, and nothing about an author's peoples.</summary>
public sealed class PapersTests
{
    private static HistoryRun Run(WorldFeatures features) => HistoryRun.Execute(new WorldConfig
    {
        Seed = 42, Years = 400, WorldSize = 4096, InitialCivilizations = 8, MapRasterResolution = 32, Features = features,
    });

    private static readonly Lazy<HistoryRun> Written = new(() => Run(WorldFeatures.Papers));

    private static readonly Lazy<WorldExport> File = new(() => Written.Value.ToExport());

    private static IReadOnlyList<ExportPaper> All => File.Value.Features!.Papers!.All;

    [Fact]
    public void TheyChangeNothingButTheirOwnPartOfTheFile()
    {
        WorldExport plain = Run(WorldFeatures.None).ToExport();
        Assert.Null(plain.Features?.Papers);
        Assert.Equal(
            WorldExporter.Fingerprint(plain),
            WorldExporter.Fingerprint(File.Value with { Meta = plain.Meta, Features = null }));
    }

    [Fact]
    public void TheSameHistoryLeavesTheSamePapers()
    {
        string first = JsonSerializer.Serialize(All);
        Assert.Equal(first, JsonSerializer.Serialize(ExportPapers.Of(Written.Value.World)!.All));
        Assert.InRange(All.Count, 40, 60);
        Assert.True(first.Length < 150_000);
    }

    [Fact]
    public void EachRestsOnWhatHappenedAndIsWrittenBySomebodyWhoLived()
    {
        WorldExport world = File.Value;
        var figures = world.Figures.ToDictionary(one => one.Id);
        var towns = world.Settlements.ToDictionary(one => one.Id);
        Assert.True(All.Select(one => one.Kind).Distinct().Count() >= 7);
        foreach (ExportPaper one in All)
        {
            Assert.NotEmpty(one.EventIds);
            // A will is written the year before the death that opens it, and a plot is known later than it is made.
            if (one.Case is not ("Will.Life" or "Letter.Plot"))
                Assert.All(one.EventIds.Take(1), id => Assert.True(world.Events[id].Year <= one.Year, one.Case));
            foreach (EntityId? id in new EntityId?[] { one.AuthorId, one.ToId })
            {
                if (id is not { Kind: EntityKind.Figure } who) continue;
                Assert.True(figures[who].BirthYear < one.Year && (figures[who].DeathYear ?? int.MaxValue) >= one.Year, $"{one.Case} {who} {one.Year}");
            }

            Assert.InRange(one.Year, towns[one.PlaceId].FoundedYear, towns[one.PlaceId].AbandonedYear ?? world.Meta.EndYear);
            Assert.Equal(one.Keeper == PaperKeeper.Ruin, towns[one.KeptAt].AbandonedYear is not null);
            Assert.Equal(one.Lines.Count, one.Lines.Distinct().Count());
        }
    }

    [Fact]
    public void TwoSidesOfOneMatterNameEachOther()
    {
        for (int i = 0; i < All.Count; i++)
        {
            if (All[i].AnswersTo is not int other) continue;
            Assert.Equal(i, All[other].AnswersTo);
            Assert.NotEqual(All[i].Case, All[other].Case);
        }

        Assert.Contains(All, one => one.AnswersTo is not null);
    }

    /// <summary>A number that the author changes is given as told and as it was, and the note beside it says so.</summary>
    [Fact]
    public void WhatIsBentIsSaidBesideIt()
    {
        foreach (ExportPaper one in All.Where(one => one.Bend is "FewerDead" or "MoreDead"))
            Assert.Equal(one.Bend == "FewerDead", one.Numbers!["told"] < one.Numbers["dead"]);
        Assert.True(All.Count(one => one.Bend == "None") < All.Count / 4);
    }

    [Theory]
    [InlineData("en")]
    [InlineData("fr")]
    public void EveryNameHasItsWords(string language)
    {
        using JsonDocument file = JsonDocument.Parse(System.IO.File.ReadAllText(
            Path.Combine(Root(), "viewer", "src", "app", "i18n", "lang", language + ".json")));
        JsonElement words = file.RootElement.GetProperty("papers");
        foreach (string key in PaperLines.AllKeys()) Has("lines." + key);
        foreach (string good in Papers.Wares.SelectMany(one => one.Goods)) Has("good." + good);
        for (int i = 1; i <= Papers.CopyistNotes; i++) Has("note." + i);
        foreach (PaperKind kind in Enum.GetValues<PaperKind>()) Has("kind." + kind);
        foreach (PaperKeeper keeper in Enum.GetValues<PaperKeeper>()) Has("keeper." + keeper);
        foreach ((string name, _) in PaperLines.Cases) Has("title." + name);
        foreach (ExportPaper one in All)
        {
            Has("bend." + one.Bend);
            Has("dating." + one.Dating);
            if (one.Season is not null) Has("season." + one.Season);
        }

        void Has(string path)
        {
            JsonElement at = words;
            foreach (string step in path.Split('.'))
                Assert.True(at.TryGetProperty(step, out at), $"{language}: {path} is missing");
            Assert.False(string.IsNullOrWhiteSpace(at.GetString()), path);
        }
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void WhatAnAuthorWroteIsLeftAloneUnlessTheyAskForIt(bool free)
    {
        string folder = Directory.CreateTempSubdirectory("historia-papers-").FullName;
        try
        {
            System.IO.File.WriteAllText(Path.Combine(folder, PeoplePack.FileName), """
                {"format":1,"peoples":[
                  {"id":"a","name":"Aans","capital":"Aanholt","homeland":{"x":900,"z":1000}},
                  {"id":"b","name":"Bens","homeland":{"x":1300,"z":1000}}]}
                """);
            string history = Path.Combine(folder, AuthoredHistory.FolderName);
            Directory.CreateDirectory(history);
            System.IO.File.WriteAllText(Path.Combine(history, "a.json"),
                """{"people":"a","facts":[{"id":"x","kind":"Text","at":0,"text":"The end."}]}""");
            PeoplePack pack = PeoplePack.Load(folder);
            WorldState world = HistoryRun.Execute(
                new WorldConfig
                {
                    Seed = 42, Years = 250, WorldSize = 2048, MapRasterResolution = 32,
                    Features = free ? WorldFeatures.Papers | WorldFeatures.FreePeoples : WorldFeatures.Papers,
                }.WithPeoples(pack),
                peoples: pack).World;

            EntityId aans = world.Peoples!.RealmOf("a");
            Assert.True(world.Peoples.IsWritten(aans));
            List<Paper> papers = Papers.Of(world);
            bool named = papers.Any(one =>
                one.Names.Values.Append(one.AuthorId).Append(one.ToId).Append(one.PlaceId).Append(one.RealmId).Append(one.KeptAt).Append(one.KeptBy).Any(Of));
            if (free) Assert.NotEmpty(papers);
            Assert.Equal(free, named);

            bool Of(EntityId id) => id == aans
                || (id.Kind == EntityKind.Settlement && (world.Settlements[id].CivilizationId == aans || world.Settlements[id].FoundedBy == aans))
                || (id.Kind == EntityKind.Figure && world.Figures[id].CivilizationId == aans);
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
