using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Peoples;
using HistoryEngine.Serialization;
using HistoryEngine.World;
using Xunit;

namespace HistoryEngine.Tests;

/// <summary>What the export says is the author's, what was asked for, and what is neither.</summary>
public sealed class OriginsTests : IDisposable
{
    private readonly string _folder = Directory.CreateTempSubdirectory("historia-origins-").FullName;

    public void Dispose() => Directory.Delete(_folder, recursive: true);

    private WorldExport Run()
    {
        File.WriteAllText(Path.Combine(_folder, PeoplePack.FileName),
            """
            {"format":1,"name":"Two shores","peoples":[
              {"id":"a","name":"Aans","capital":"Aanholt","provisional":true,"homeland":{"x":900,"z":1000}},
              {"id":"b","name":"Bens","homeland":{"x":1300,"z":1000}}],
             "schedule":[
              {"id":"w","do":"War","people":"b","with":"a","at":-20,"text":"The pastures."},
              {"id":"d","do":"RulerDies","people":"b","at":-30}]}
            """);
        Directory.CreateDirectory(Path.Combine(_folder, AuthoredHistory.FolderName));
        File.WriteAllText(Path.Combine(_folder, AuthoredHistory.FolderName, "a.json"),
            """
            {"people":"a","eras":[{"id":"old","title":"The Old Days","from":-300,"to":-50}],"facts":[
              {"id":"myth","kind":"Text","at":-280,"text":"Before anyone counted."},
              {"id":"town","kind":"TownFounded","at":-60,"name":"Dunmere"},
              {"id":"rule","kind":"Ruler","from":-55,"to":-45,"name":"Tobbin","text":"Tobbin reigns."},
              {"id":"war","kind":"War","with":"b","at":-70},
              {"id":"peace","kind":"Peace","with":"b","at":-66}]}
            """);
        PeoplePack pack = PeoplePack.Load(_folder);
        return HistoryRun.Execute(
            new WorldConfig { Seed = 42, Years = 120, WorldSize = 2048, MapRasterResolution = 32 }.WithPeoples(pack),
            peoples: pack).ToExport();
    }

    [Fact]
    public void AWorldSaysWhatItsAuthorWrote()
    {
        WorldExport export = Run();
        ExportAuthored authored = export.Authored!;
        ExportAuthoredPeople people = authored.Peoples[0];

        Assert.Equal("Two shores", authored.Name);
        Assert.True(people.Provisional);
        Assert.Equal("Aans", export.Civilizations.Single(one => one.Id == people.CivilizationId).Name);

        ExportEra era = Assert.Single(people.Eras);
        Assert.Equal(("The Old Days", -179, 71), (era.Title, era.FromYear, era.ToYear));

        ExportFact Fact(string id) => people.Facts.Single(one => one.Id == id);
        Assert.Equal(Verdict.OutsideTheRun, Fact("myth").Verdict);
        Assert.Equal("Dunmere", export.Settlements.Single(one => one.Id == Fact("town").About).Name);
        Assert.Equal("Tobbin", export.Figures.Single(one => one.Id == Fact("rule").About).Name);
        Assert.Equal(Fact("war").About, Fact("peace").About);

        // The people, the town, the ruler and the war are the author's; nobody else is.
        foreach (string id in new[] { "town", "rule", "war" }) Assert.Contains(Fact(id).About!.Value, authored.Canon);
        Assert.All(export.Figures.Where(one => one.Name != "Tobbin"), one => Assert.DoesNotContain(one.Id, authored.Canon));

        List<EventKind> Kinds(IReadOnlyList<int> ids) =>
            ids.Select(id => export.Events.Single(one => one.Id == id).Kind).ToList();
        List<EventKind> canon = Kinds(authored.CanonEvents);
        Assert.Equal(1, canon.Count(kind => kind == EventKind.WarDeclared));
        Assert.Equal(1, canon.Count(kind => kind == EventKind.WarEnded));
        Assert.Equal(1, canon.Count(kind => kind == EventKind.RulerCrowned));
        Assert.Contains(EventKind.HistoryWritten, canon);

        List<EventKind> asked = Kinds(authored.ScheduledEvents);
        Assert.Contains(EventKind.WarDeclared, asked);
        Assert.Contains(EventKind.HistoryWritten, asked);
        Assert.Contains(EventKind.FigureDied, asked);

        ExportInstruction war = authored.Schedule.Single(one => one.Id == "w");
        Assert.True(war.Done, war.Outcome);
        Assert.Contains(war.WarId!.Value, authored.Scheduled);
        Assert.Empty(authored.CanonEvents.Intersect(authored.ScheduledEvents));
    }

    [Fact]
    public void AWorldWithoutAnAuthorSaysNothing()
    {
        WorldExport export = HistoryRun.Execute(
            new WorldConfig { Seed = 42, Years = 30, WorldSize = 2048, MapRasterResolution = 32 }).ToExport();

        Assert.Null(export.Authored);
        Assert.DoesNotContain("\"authored\"", WorldExporter.ToJson(export));
    }
}
