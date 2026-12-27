using System.Text.Json;
using System.Text.Json.Nodes;
using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Peoples;
using HistoryEngine.Serialization;
using HistoryEngine.World;
using Xunit;

namespace HistoryEngine.Tests;

/// <summary>Those who live where no realm does yet, and that nobody else notices them.</summary>
public sealed partial class EarlyCenturiesTests : IDisposable
{
    private readonly string _folder = Directory.CreateTempSubdirectory("historia-early-").FullName;

    public void Dispose() => Directory.Delete(_folder, recursive: true);

    private PeoplePack Pack()
    {
        // Sixteen by sixteen places over the whole map, two cultures to a quarter and three ways of life.
        string[] lives = { "farming", "herding", "gathering" };
        IEnumerable<string> places = Enumerable.Range(0, 256).Select(i => FormattableString.Invariant(
            $$"""{"x":{{(i % 16 + 0.5) / 16}},"z":{{(i / 16 + 0.5) / 16}},"people":{{4000 + (i * 37 % 9000)}},"villages":1,"life":"{{lives[i % 3]}}","culture":{{i % 32 / 4}},"since":3000}"""));
        IEnumerable<string> cultures = Enumerable.Range(0, 8).Select(i =>
            $$"""{"id":{{i}},"before":9000,"x":0.5,"z":0.5,"skill":"fire"}""");
        File.WriteAllText(Path.Combine(_folder, "origins.json"),
            $$"""{"format":1,"cell":{"x":0.0625,"z":0.0625},"cultures":[{{string.Join(",", cultures)}}],"places":[{{string.Join(",", places)}}]}""");
        File.WriteAllText(Path.Combine(_folder, PeoplePack.FileName),
            """
            {"format":1,"origins":{"file":"origins.json","realms":1},"peoples":[
              {"id":"a","name":"Aans","appears":200,"homeland":{"x":900,"z":1000}},
              {"id":"b","name":"Bens","appears":180,"homeland":{"x":1300,"z":1000}}]}
            """);
        return PeoplePack.Load(_folder);
    }

    private static HistoryRun Run(PeoplePack pack, bool early, ulong seed = 42, WorldFeatures features = WorldFeatures.None) => HistoryRun.Execute(
        new WorldConfig
        {
            Seed = seed, Years = 400, WorldSize = 4096, MapRasterResolution = 32, EarlyCenturies = early, Features = features,
        }.WithPeoples(pack),
        peoples: pack);

    private static bool Told(HistoryEvent one) => one.Kind.ToString().StartsWith("Early", StringComparison.Ordinal);

    [Theory]
    [InlineData(42, WorldFeatures.None)]
    [InlineData(7, WorldFeatures.None)]
    [InlineData(42, WorldFeatures.FirstPeoples)]
    [InlineData(7, WorldFeatures.FirstPeoples | WorldFeatures.Refugees)]
    public void TheRestOfTheHistoryIsTheSame(ulong seed, WorldFeatures features)
    {
        PeoplePack pack = Pack();
        HistoryRun without = Run(pack, false, seed, features & ~WorldFeatures.FirstPeoples), with = Run(pack, true, seed, features);
        Assert.Contains(with.World.Chronicle.Events, Told);

        JsonObject plain = JsonNode.Parse(WorldExporter.ToJson(without.ToExport()))!.AsObject();
        JsonObject told = JsonNode.Parse(WorldExporter.ToJson(with.ToExport()))!.AsObject();
        Assert.DoesNotContain("\"Early", plain.ToJsonString(), StringComparison.Ordinal);
        Assert.Null(plain["authored"]!["origins"]!["groups"]);

        // Take out what was added, and give the entries back the numbers they had.
        var number = new Dictionary<int, int>();
        var kept = new JsonArray();
        foreach (JsonNode? one in told["events"]!.AsArray().ToList())
        {
            if (one!["kind"]!.GetValue<string>().StartsWith("Early", StringComparison.Ordinal)) continue;
            number[one["id"]!.GetValue<int>()] = kept.Count;
            JsonNode copy = one.DeepClone();
            copy["id"] = kept.Count;
            kept.Add(copy);
        }

        told["events"] = kept;
        foreach (string list in new[] { "canonEvents", "scheduledEvents" })
        {
            // Left out of the file when nothing was written about an event.
            if (told["authored"]![list] is not JsonArray ids) continue;
            told["authored"]![list] = new JsonArray(
                ids.Select(id => (JsonNode)number[id!.GetValue<int>()]).ToArray());
        }

        foreach (JsonNode? site in told["holySites"]?.AsArray() ?? [])
        {
            if (site!["description"]?["dedicateeEventId"] is { } id)
            {
                site["description"]!["dedicateeEventId"] = number[id.GetValue<int>()];
            }
        }

        told["authored"]!["origins"]!.AsObject().Remove("groups");
        told["authored"]!["origins"]!.AsObject().Remove("meetings");
        told["authored"]!["origins"]!.AsObject().Remove("tribes");
        told["meta"]!["generation"]!.AsObject().Remove("features");
        plain["meta"]!["generation"]!.AsObject().Remove("features");
        if (!features.HasFlag(WorldFeatures.Refugees)) told.Remove("features");
        told["meta"]!["generation"]!.AsObject().Remove("earlyCenturies");
        foreach (KeyValuePair<string, JsonNode?> line in told["narration"]!.AsObject().ToList())
        {
            if (line.Key.StartsWith("Early", StringComparison.Ordinal)) told["narration"]!.AsObject().Remove(line.Key);
        }

        foreach (string field in new[] { "configHash", "eventCount" })
        {
            told["meta"]!.AsObject().Remove(field);
            plain["meta"]!.AsObject().Remove(field);
        }

        Assert.Equal(plain.ToJsonString(), told.ToJsonString());
    }

    [Fact]
    public void GroupsLiveUntilARealmTakesTheirCountry()
    {
        WorldState world = Run(Pack(), true).World;
        EarlyCenturies early = world.Peoples!.Early!;
        Assert.NotEmpty(early.Groups);
        Assert.Contains(early.Groups, one => one.End == EarlyEnd.Joined);
        Assert.Contains(early.Groups, one => one.Parent is not null);

        for (int i = 0; i < early.Groups.Count; i++)
        {
            EarlyCenturies.Group one = early.Groups[i];
            Assert.Equal(i, one.Id);
            Assert.True(one.Parent is null || one.Parent < one.Id);
            Assert.Equal(one.ToYear is null, one.End is null);
            Assert.Equal(one.End == EarlyEnd.Joined, one.Realm is not null);
            Assert.Equal(one.FromYear, one.Stays[0].Year);
            Assert.True(one.ToYear is null || one.Stays[^1].Year <= one.ToYear);
            Assert.All(one.Stays, stay => Assert.True(stay.X is >= 0 and < 1 && stay.Z is >= 0 and < 1 && stay.People >= 0));
            for (int s = 1; s < one.Stays.Count; s++) Assert.True(one.Stays[s - 1].Year < one.Stays[s].Year);

            // The realm it joined was there by then.
            if (one.Realm is { } realm) Assert.True(world.Civilizations[realm].FoundedYear <= one.ToYear);
        }

        double Moves(WayOfLife life)
        {
            List<EarlyCenturies.Group> all = early.Groups.Where(one => one.Life == life).ToList();
            return (double)all.Sum(one => one.Stays.Count) / all.Sum(one => (one.ToYear ?? world.EndYear) - one.FromYear + 1);
        }

        Assert.True(Moves(WayOfLife.Gathering) > Moves(WayOfLife.Herding));
        Assert.True(Moves(WayOfLife.Herding) > Moves(WayOfLife.Farming));
    }

    [Fact]
    public void NobodyOutlivesAWrittenEnding()
    {
        PeoplePack pack = Pack();
        WorldState open = Run(pack, true).World;
        Assert.Contains(open.Peoples!.Early!.Groups, one => one.ToYear is null);

        string file = Path.Combine(_folder, PeoplePack.FileName);
        File.WriteAllText(file, File.ReadAllText(file).Replace(
            "{\"format\":1,", "{\"format\":1,\"ending\":{\"name\":\"The Long Dark\",\"text\":\"Every fire went out.\"},", StringComparison.Ordinal));
        WorldState closed = Run(PeoplePack.Load(_folder), true).World;
        EarlyCenturies early = closed.Peoples!.Early!;
        Assert.Contains(early.Groups, one => one.End == EarlyEnd.Died && one.ToYear == closed.EndYear);
        Assert.All(early.Groups, one => Assert.NotNull(one.ToYear));
        Assert.All(early.Meetings, one => Assert.NotNull(one.ToYear));
    }

    [Fact]
    public void MeetingsAreHeldByThoseNearby()
    {
        EarlyCenturies early = Run(Pack(), true).World.Peoples!.Early!;
        Assert.NotEmpty(early.Meetings);
        Assert.Contains(early.Meetings, one => one.Monument is not null);
        Assert.All(early.Meetings, one =>
        {
            Assert.True(one.Groups.Count >= 2);
            Assert.All(one.Groups, id => Assert.InRange(id, 0, early.Groups.Count - 1));
            if (one.Monument is { } work) Assert.True(work.Year >= one.FromYear && (one.ToYear is null || work.Year <= one.ToYear));
        });
    }

    [Fact]
    public void TheChronicleStaysInOrderAndNamesNoPeople()
    {
        WorldState world = Run(Pack(), true).World;
        IReadOnlyList<HistoryEvent> events = world.Chronicle.Events;
        for (int i = 0; i < events.Count; i++)
        {
            Assert.Equal(i, events[i].Id);
            Assert.True(i == 0 || events[i - 1].At.CompareTo(events[i].At) <= 0);
        }

        foreach (HistoryEvent one in events.Where(Told))
        {
            Assert.All(one.References(), id => Assert.Equal(EntityKind.Region, id.Kind));
            Assert.DoesNotContain("{", world.Narrate(one));
        }
    }

    [Fact]
    public void TheSameSeedTellsTheSame() => Assert.Equal(
        WorldExporter.Fingerprint(Run(Pack(), true).ToExport()), WorldExporter.Fingerprint(Run(Pack(), true).ToExport()));

    [Fact]
    public void StaysKeepFourPlacesInTheFile()
    {
        string json = JsonSerializer.Serialize(new EarlyStay(1, 1835 / 10000m, 0.5m, 12), Json.Compact);
        Assert.Contains("0.1835", json);
    }

    [Fact]
    public void APlaceOfTheMiddleSizeIsAHundredPeople()
    {
        Assert.Equal(100, EarlyCenturies.Reckon(30_000, 304, 30_000L * 304));
        Assert.Equal(EarlyCenturies.FewestPeople, EarlyCenturies.Reckon(22, 304, 30_000L * 304));
    }

    [Fact]
    public void WithoutOriginsItIsRefused()
    {
        Assert.Throws<InvalidOperationException>(() => HistoryRun.Execute(
            new WorldConfig { Seed = 1, Years = 1, EarlyCenturies = true }));
    }
}
