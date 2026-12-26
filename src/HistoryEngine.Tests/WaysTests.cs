using System.Text.Json;
using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Peoples;
using HistoryEngine.Serialization;
using HistoryEngine.World;
using Xunit;

namespace HistoryEngine.Tests;

/// <summary>The customs of a world: a fact under each, no two peoples alike, and nothing an author wrote.</summary>
public sealed class WaysTests
{
    private static HistoryRun Run(WorldFeatures features) => HistoryRun.Execute(new WorldConfig
    {
        Seed = 42, Years = 400, WorldSize = 4096, InitialCivilizations = 8, MapRasterResolution = 32, Features = features,
    });

    private static readonly Lazy<HistoryRun> Made = new(() => Run(WorldFeatures.Customs));

    private static readonly Lazy<WorldExport> Kept = new(() => Made.Value.ToExport());

    private static ExportCustoms Customs => Kept.Value.Features!.Customs!;

    [Fact]
    public void TheyChangeNothingButTheirOwnPartOfTheFile()
    {
        WorldExport plain = Run(WorldFeatures.None).ToExport();
        Assert.Equal(
            WorldExporter.Fingerprint(plain),
            WorldExporter.Fingerprint(Kept.Value with { Meta = plain.Meta, Features = null }));
    }

    [Fact]
    public void TheSameWorldHasTheSameCustoms()
    {
        WorldExport again = Run(WorldFeatures.Customs).ToExport();
        Assert.Equal(JsonSerializer.Serialize(Customs), JsonSerializer.Serialize(again.Features!.Customs));
    }

    [Fact]
    public void EachRestsOnAFactThatCameFirst()
    {
        WorldExport world = Kept.Value;
        Assert.NotEmpty(Customs.Realms);
        foreach (ExportRealmCustoms realm in Customs.Realms)
        {
            var civ = world.Civilizations.Single(one => one.Id == realm.RealmId);
            int last = civ.EndedYear ?? world.Meta.EndYear;
            foreach (ExportLaw law in realm.Laws) Holds(law.Source, law.Year, law.Fate, law.Taken);
            foreach (ExportFeast feast in realm.Feasts)
            {
                Holds(feast.Source, feast.Since, feast.Fate, feast.Taken);
                Assert.InRange(feast.Day, 0, Customs.DaysPerYear - 1);
                if (feast.Dated) Assert.Equal(world.Events[feast.Source.EventId!.Value].Day, feast.Day);
            }

            foreach (ExportSaying saying in realm.Sayings) Holds(saying.Source, last, null, saying.Taken);

            void Holds(ExportWaySource source, int year, ExportWayFate? fate, ExportWayTaken? taken)
            {
                Assert.InRange(year, source.Year, last);
                if (source.EventId is { } id) Assert.Equal(world.Events[id].Year, source.Year);
                else Assert.Equal("Beast", source.Fact);
                if (taken is not null) Assert.Equal(world.Events[taken.EventId].Year, taken.Year);
                if (fate?.EventId is not { } changed) return;
                Assert.Equal(world.Events[changed].Year, fate.Year);
                Assert.True(fate.Year >= year);
                Assert.NotEqual(WayState.Kept, fate.State);
            }
        }
    }

    [Fact]
    public void TwoPeoplesShareALineOnlyWhenOneTookItFromTheOther()
    {
        var owners = new Dictionary<string, EntityId>(StringComparer.Ordinal);
        var taken = new List<(string Line, ExportWayTaken From)>();
        foreach (ExportRealmCustoms realm in Customs.Realms)
        {
            IEnumerable<(string Line, ExportWayTaken? Taken)> all = realm.Laws.Select(law => ("law " + law.Line, law.Taken))
                .Concat(realm.Feasts.Select(feast => ("feast " + feast.Line, feast.Taken)))
                .Concat(realm.Sayings.Select(saying => ("saying " + saying.Line, saying.Taken)));
            foreach ((string line, ExportWayTaken? from) in all)
            {
                if (from is null) Assert.True(owners.TryAdd(line, realm.RealmId), line);
                else taken.Add((line, from));
            }
        }

        Assert.All(taken, one => Assert.Equal(one.From.FromId, owners[one.Line]));
    }

    [Fact]
    public void ALawSaysWhoReignedWhenItWasMade()
    {
        WorldState world = Made.Value.World;
        foreach (ExportRealmCustoms realm in Customs.Realms)
        {
            foreach (ExportLaw law in realm.Laws.Where(law => law.RulerId is not null))
            {
                Assert.Contains(
                    world.Figures[law.RulerId!.Value].Offices,
                    held => held.Kind == OfficeKind.Ruler && held.CivilizationId == realm.RealmId
                        && held.FromYear <= law.Year && (held.ToYear ?? world.EndYear) >= law.Year);
            }
        }
    }

    [Theory]
    [InlineData("en")]
    [InlineData("fr")]
    public void EveryLineHasItsWords(string language)
    {
        using JsonDocument file = JsonDocument.Parse(File.ReadAllText(
            Path.Combine(Root(), "viewer", "src", "app", "i18n", "lang", language + ".json")));
        JsonElement words = file.RootElement.GetProperty("customs");
        foreach (WayLine line in WayLines.Laws) Has("laws", line.Name, "name", "rule", "broken");
        foreach (WayLine line in WayLines.Feasts) Has("feasts", line.Name, "name", "rite");
        foreach (WayLine line in WayLines.Sayings) Has("sayings", line.Name, "text", "meaning");
        foreach (string kind in WayLines.Laws.Select(line => line.Kind).Distinct()) Text("lawKind", kind);
        foreach (string kind in WayLines.Sayings.Select(line => line.Kind).Distinct()) Text("sayingKind", kind);
        foreach (WayLine line in WayLines.Foods) Text("food", line.Name);
        foreach (WayLine line in WayLines.Wear) Text("wear", line.Name);
        foreach (WayLine line in WayLines.Bans) Text("ban", line.Name);

        void Has(string group, string name, params string[] parts)
        {
            foreach (string part in parts)
                Assert.False(string.IsNullOrWhiteSpace(words.GetProperty(group).GetProperty(name).GetProperty(part).GetString()), name);
        }

        void Text(string group, string name) => Assert.False(string.IsNullOrWhiteSpace(words.GetProperty(group).GetProperty(name).GetString()), name);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void AWrittenPeopleIsLeftAloneUnlessItIsFreed(bool free)
    {
        string folder = Directory.CreateTempSubdirectory("historia-ways-").FullName;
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
                    Features = free ? WorldFeatures.Customs | WorldFeatures.FreePeoples : WorldFeatures.Customs,
                }.WithPeoples(pack),
                peoples: pack).World;

            EntityId aans = world.Peoples!.RealmOf("a");
            Assert.True(world.Peoples.IsWritten(aans));
            List<RealmWays> all = Ways.Of(world);
            Assert.Equal(free, all.Exists(one => one.RealmId == aans));
            if (free) return;

            foreach (RealmWays one in all)
            {
                IEnumerable<WaySource> sources = one.Laws.Select(law => law.Source)
                    .Concat(one.Feasts.Select(feast => feast.Source)).Concat(one.Sayings.Select(saying => saying.Source));
                Assert.All(sources, from => Assert.False(from.FoeId == aans || IsTheirs(from.PlaceId) || IsTheirs(from.WhoId)));
            }

            bool IsTheirs(EntityId id) => id.Kind switch
            {
                EntityKind.Settlement when !id.IsNone => world.Settlements[id].FoundedBy == aans,
                EntityKind.Figure when !id.IsNone => world.Figures[id].CivilizationId == aans,
                _ => false,
            };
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
