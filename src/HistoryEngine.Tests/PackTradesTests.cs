using System.Text.Json.Nodes;
using HistoryEngine.Entities;
using HistoryEngine.Peoples;
using HistoryEngine.Serialization;
using HistoryEngine.World;
using Xunit;

namespace HistoryEngine.Tests;

/// <summary>Trades renamed, forbidden and added by a pack, in a history that stays the same.</summary>
public sealed class PackTradesTests : IDisposable
{
    private const string Section = """
        {
          "rename": { "tailor": "Threadwrights", "smith": { "en": "Emberwrights", "fr": "Braisiers" }, "potter": { "fr": "Tourneurs d’argile" } },
          "forbid": ["locksmith", "farrier", "tilemaker", "innkeeper"],
          "add": [
            { "id": "bellwright", "name": { "en": "Bellwrights", "fr": "Campaniers" }, "family": "Metal", "tier": "Hamlet",
              "weight": 2.5, "craft": "Smith" },
            { "id": "mossgatherer", "name": "Quellmen", "family": "fields", "tier": "hamlet", "weight": 0.9, "onTheLand": true },
            { "id": "tideling", "name": "Tidelings", "family": "Water", "tier": "Hamlet", "weight": 9, "needs": ["Coast", "Seat", "Mine", "Vines"] }
          ]
        }
        """;

    private readonly string _folder = Directory.CreateTempSubdirectory("historia-trades-").FullName;

    public void Dispose() => Directory.Delete(_folder, recursive: true);

    private PeoplePack Pack(string? trades)
    {
        File.WriteAllText(
            Path.Combine(_folder, PeoplePack.FileName),
            """{"format":1,"others":2,"peoples":[{"id":"tobbin","name":"Tobbin"},{"id":"marrow","name":"Marrow"}]"""
                + (trades is null ? "}" : ",\"trades\":" + trades + "}"));
        return PeoplePack.Load(_folder);
    }

    private static WorldExport World(PeoplePack pack) =>
        HistoryRun.Execute(
            new WorldConfig { Seed = 42, Years = 260, MapRasterResolution = 32 }.WithPeoples(pack), peoples: pack).ToExport();

    /// <summary>The file without what a pack's trades may change.</summary>
    private static string Rest(WorldExport export)
    {
        JsonNode file = JsonNode.Parse(WorldExporter.ToJson(export))!;
        file["meta"]!.AsObject().Remove("configHash");
        file["authored"]!.AsObject().Remove("tradeNames");
        foreach (JsonNode? town in file["settlements"]!.AsArray()) town!.AsObject().Remove("trades");
        foreach (JsonNode? figure in file["figures"]!.AsArray()) figure!.AsObject().Remove("specialty");
        return file.ToJsonString();
    }

    [Fact]
    public void OnlyTheTradesOfTheTownsChange()
    {
        WorldExport bare = World(Pack(null));
        WorldExport own = World(Pack(Section));

        Assert.Equal(Rest(bare), Rest(own));
        Assert.Null(bare.Authored!.TradeNames);
        Assert.DoesNotContain("tradeNames", WorldExporter.ToJson(bare), StringComparison.Ordinal);

        HashSet<string> before = Seen(bare);
        HashSet<string> after = Seen(own);
        foreach (string gone in new[] { "locksmith", "farrier", "tilemaker", "innkeeper", "tiler" })
        {
            Assert.DoesNotContain(gone, after);
        }

        // Otherwise the lines above would hold for a world that never had them.
        Assert.Contains("farrier", before);
        Assert.Contains("innkeeper", before);

        Assert.Contains("bellwright", after);
        Assert.DoesNotContain("tideling", after);
        Assert.Contains(own.Settlements.SelectMany(town => town.Trades ?? Array.Empty<TownTradeSpan>()),
            span => span is { Trade: "mossgatherer", Family: TradeFamily.Fields, OnTheLand: true });

        Assert.Contains(bare.Figures, figure => figure.Specialty == "farrier");
        Assert.DoesNotContain(own.Figures, figure => figure.Specialty is "farrier" or "locksmith");
        Assert.Contains(own.Figures, figure => figure.Specialty == "bellwright");
        Assert.All(own.Figures.Where(figure => figure.Specialty == "bellwright"), figure => Assert.Equal(Craft.Smith, figure.Craft));
    }

    private static HashSet<string> Seen(WorldExport export) =>
        export.Settlements.SelectMany(town => town.Trades ?? Array.Empty<TownTradeSpan>()).Select(span => span.Trade).ToHashSet();

    [Fact]
    public void TheFileCarriesTheAuthorsWords()
    {
        PeoplePack pack = Pack(Section);
        WorldExport export = HistoryRun.Execute(
            new WorldConfig { Seed = 42, Years = 1, MapRasterResolution = 32 }.WithPeoples(pack), peoples: pack).ToExport();

        JsonObject names = JsonNode.Parse(WorldExporter.ToJson(export))!["authored"]!["tradeNames"]!.AsObject();
        Assert.Equal(
            new[] { "bellwright", "mossgatherer", "potter", "smith", "tailor", "tideling" }, names.Select(name => name.Key));
        Assert.Equal("Campaniers", (string?)names["bellwright"]!["fr"]);
        Assert.Equal("Quellmen", (string?)names["mossgatherer"]!["en"]);
        Assert.Equal("Quellmen", (string?)names["mossgatherer"]!["fr"]);
        Assert.Equal("Tourneurs d’argile", (string?)names["potter"]!["fr"]);
        Assert.False(names["potter"]!.AsObject().ContainsKey("en"));
    }

    /// <summary>A section that asks for nothing is a world of its own identity and the same towns.</summary>
    [Fact]
    public void AnEmptySectionChangesNoTrade()
    {
        Assert.Null(Pack("{}").Trades!.Names());
        TradeTable table = Pack("{}").Trades!.Table();
        Assert.Equal(TownTrades.All, table.All);
        Assert.All(Enumerable.Range(0, table.All.Count), at => Assert.False(table.Forbids(at)));
    }

    [Fact]
    public void AFileOfItsOwnTakesThePlaceOfTheSection()
    {
        string before = Pack(Section).Digest;
        File.WriteAllText(Path.Combine(_folder, PeoplePack.TradesName), """{ "forbid": ["hatter"], /* Dunmere goes bareheaded. */ }""");
        PeoplePack pack = Pack(Section);

        Assert.NotEqual(before, pack.Digest);
        Assert.Equal(new[] { "hatter" }, pack.Trades!.Forbid);
        Assert.Empty(pack.Trades.Add);

        File.WriteAllText(Path.Combine(_folder, PeoplePack.TradesName), """{ "forbid": "hatter" }""");
        Assert.Contains("trades.json, $.forbid", Assert.Throws<PeoplePackException>(() => Pack(Section)).Message, StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("""{ "renamed": {} }""", "trades: unknown key 'renamed'")]
    [InlineData("""{ "rename": { "blaksmith": "Pellam" } }""", "trades.rename: no trade 'blaksmith'")]
    [InlineData("""{ "rename": { "smith": "" } }""", "trades.rename, 'smith': a name must be a text and cannot be empty")]
    [InlineData("""{ "rename": { "smith": {} } }""", "trades.rename, 'smith': needs a name in 'en', 'fr' or both")]
    [InlineData("""{ "rename": { "smith": { "de": "Corrin" } } }""", "no language 'de'")]
    [InlineData("""{ "rename": { "hatter": "Corrin" }, "forbid": ["hatter"] }""", "'hatter' is forbidden as well")]
    [InlineData("""{ "forbid": ["hater"] }""", "trades.forbid: no trade 'hater'")]
    [InlineData("""{ "forbid": ["smith"] }""", "'smith' is a craft that people of the chronicle take up")]
    [InlineData("""{ "add": [{ "name": "Quell" }] }""", "trades.add[0]: needs an 'id'")]
    [InlineData("""{ "add": [{ "id": "hatter", "name": "Quell", "family": "Cloth", "tier": "Town", "weight": 1 }] }""", "trades.add, 'hatter': the engine has a trade of that id")]
    [InlineData("""{ "add": [{ "id": "q", "family": "Cloth", "tier": "Town", "weight": 1 }] }""", "trades.add, 'q': needs a name")]
    [InlineData("""{ "add": [{ "id": "q", "name": "Quell", "tier": "Town", "weight": 1 }] }""", "needs a 'family'; known: Fields")]
    [InlineData("""{ "add": [{ "id": "q", "name": "Quell", "family": "Clouds", "tier": "Town", "weight": 1 }] }""", "no family 'Clouds'")]
    [InlineData("""{ "add": [{ "id": "q", "name": "Quell", "family": "Cloth", "tier": "Camp", "weight": 1 }] }""", "no tier 'Camp'")]
    [InlineData("""{ "add": [{ "id": "q", "name": "Quell", "family": "Cloth", "tier": "Town" }] }""", "needs a 'weight'")]
    [InlineData("""{ "add": [{ "id": "q", "name": "Quell", "family": "Cloth", "tier": "Town", "weight": 0 }] }""", "weight must be above 0")]
    [InlineData("""{ "add": [{ "id": "q", "name": "Quell", "family": "Cloth", "tier": "Town", "weight": 1, "needs": ["Magic"] }] }""", "no need 'Magic'; known: Ore")]
    [InlineData("""{ "add": [{ "id": "q", "name": "Quell", "family": "Cloth", "tier": "Town", "weight": 1, "craft": "Hatter" }] }""", "no craft 'Hatter'")]
    [InlineData("""{ "add": [{ "id": "q", "name": "Quell", "family": "Cloth", "tier": "Town", "weight": 1, "colour": 1 }] }""", "trades.add, 'q': unknown key 'colour'")]
    [InlineData("""{ "add": [{ "id": "q", "name": "Quell", "family": "Cloth", "tier": "Town", "weight": 1 }, { "id": "q", "name": "Quell", "family": "Cloth", "tier": "Town", "weight": 1 }] }""", "id used twice")]
    public void AMistakeIsRefusedAndNamed(string trades, string said) =>
        Assert.Contains(said, Assert.Throws<PeoplePackException>(() => Pack(trades)).Message, StringComparison.Ordinal);

    /// <summary>An author can only name what the reference lists.</summary>
    [Fact]
    public void TheReferenceListsEveryTradeAndNeed()
    {
        string reference = File.ReadAllText(Path.Combine(EngineSource.Root, "..", "..", "docs", "reference", "export.md"));
        string guide = File.ReadAllText(Path.Combine(EngineSource.Root, "..", "..", "docs", "guide", "peoples.md"));

        Assert.All(TownTrades.All, trade => Assert.Contains($"`{trade.Id}`", reference, StringComparison.Ordinal));
        Assert.All(Enum.GetNames<TradeNeed>().Where(need => need != "None"),
            need => Assert.Contains($"`{need}`", guide, StringComparison.Ordinal));
    }
}
