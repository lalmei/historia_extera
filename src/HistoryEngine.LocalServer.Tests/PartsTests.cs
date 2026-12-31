using System.Text;
using System.Text.Json.Nodes;
using Xunit;

namespace HistoryEngine.LocalServer.Tests;

/// <summary>The rules this server shares with <c>viewer/dev</c> and <c>viewer/src/app/rerun.mjs</c>.</summary>
public sealed class PartsTests
{
    [Fact]
    public void TheFeaturesAreTheEnginesOwnAndNameTheFile()
    {
        Assert.Equal(HistoryEngine.World.FeatureNames.All, FeatureChoice.Names);
        var asked = RunParams.Read(name => name == "features" ? new JsonArray("ruins", "dragons", "land") : null);
        Assert.Equal("land,ruins", asked.Features);
        Assert.Equal("world-s42-y300-c8-z4096-f401.hxw", WorldFiles.NameFor(asked, 300));
        Assert.Equal("land,ruins", RunParams.Read(name => asked.ToJson()[name]).Features);
    }

    [Fact]
    public void TheGrowthGoesWithBirthsAndDeathsAndNamesTheFile()
    {
        static RunParams Of(string features, JsonNode growth) => RunParams.Read(name => name switch
        {
            "features" => JsonValue.Create(features), "growth" => growth.DeepClone(), _ => null,
        });
        RunParams asked = Of("births-and-deaths", 10);
        Assert.Equal("world-s42-y300-c8-z4096-f200000000-g10.hxw", WorldFiles.NameFor(asked, 300));
        Assert.Equal(10, RunParams.Read(name => asked.ToJson()[name]).Growth);
        Assert.Null(Of("births-and-deaths", 20).Growth);
        Assert.Null(Of("births-and-deaths", 1).Growth);
        Assert.Null(Of("births-and-deaths", 41).Growth);
        Assert.Null(Of("land", 10).Growth);
        Assert.NotNull(WorldFiles.PlanetOf("world-s42-y12-c2-z4096-f280000000-h150-g20-orogen.json.gz"));
    }

    [Fact]
    public void TheHarshnessGoesWithHardSeasonsAndNamesTheFile()
    {
        static RunParams Of(string features, JsonNode harshness) => RunParams.Read(name => name switch
        {
            "features" => JsonValue.Create(features), "harshness" => harshness.DeepClone(), _ => null,
        });
        RunParams asked = Of("hard-seasons", 150);
        Assert.Equal("world-s42-y300-c8-z4096-f80000000-h150.hxw", WorldFiles.NameFor(asked, 300));
        Assert.Equal(150, RunParams.Read(name => asked.ToJson()[name]).Harshness);
        Assert.Equal(0, Of("hard-seasons", "0").Harshness);
        Assert.Null(Of("hard-seasons", 100).Harshness);
        Assert.Null(Of("hard-seasons", 301).Harshness);
        Assert.Null(Of("land", 150).Harshness);
        Assert.NotNull(WorldFiles.PlanetOf("world-s42-y12-c2-z4096-f80000000-h150-orogen.json.gz"));
    }

    private const string Orogen = "world-s42-y12-c2-z4096-ewp-orogen.json.gz";

    [Fact]
    public void AWorldHasOneNameWhateverFormItIsKeptIn()
    {
        string worlds = Directory.CreateTempSubdirectory("historia-forms-").FullName;
        try
        {
            File.WriteAllText(Path.Combine(worlds, "story.json.gz"), "");
            File.WriteAllText(Path.Combine(worlds, "story-2.json"), "");
            Assert.True(WorldFiles.Taken(worlds, "story.hxw"));
            Assert.False(WorldFiles.Taken(worlds, "stor.hxw"));
            WorldFiles.DropOtherForms(worlds, "story.hxw");
            Assert.False(WorldFiles.Taken(worlds, "story.hxw"));
            Assert.True(WorldFiles.Taken(worlds, "story-2.hxw"));
        }
        finally
        {
            Directory.Delete(worlds, recursive: true);
        }
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public void ThePlanetAndTheStateStayForAsLongAsTheWorldHasAnotherForm(bool permanent)
    {
        string root = Directory.CreateTempSubdirectory("historia-forms-").FullName;
        string worlds = Directory.CreateDirectory(Path.Combine(root, "worlds")).FullName, trash = Path.Combine(root, "trash");
        string[] Left() => [.. Directory.EnumerateFiles(worlds).Select(file => Path.GetFileName(file)).Order(StringComparer.Ordinal)];
        const string Stem = "world-s7-y300-c2-z4096";
        try
        {
            foreach (string name in new[] { "-orogen.json.gz", "-orogen.hxw", "-orogen.state.gz", ".orogen" })
            {
                File.WriteAllText(Path.Combine(worlds, Stem + name), name);
            }

            WorldFiles.Remove(worlds, trash, Stem + "-orogen.json.gz", permanent);
            Assert.Equal([Stem + "-orogen.hxw", Stem + "-orogen.state.gz", Stem + ".orogen"], Left());

            WorldFiles.Remove(worlds, trash, Stem + "-orogen.hxw", permanent);
            Assert.Empty(Left());
            Assert.Equal(permanent ? 0 : 4, Directory.Exists(trash) ? Directory.GetFiles(trash).Length : 0);
        }
        finally
        {
            Directory.Delete(root, recursive: true);
        }
    }

    [Fact]
    public void ContinuingAWorldLeavesItsOtherFormWhole()
    {
        string root = Directory.CreateTempSubdirectory("historia-forms-").FullName;
        string worlds = Directory.CreateDirectory(Path.Combine(root, "worlds")).FullName;
        string output = Path.Combine(Directory.CreateDirectory(Path.Combine(root, "run")).FullName, "world.json.gz");
        string[] Left() => [.. Directory.EnumerateFiles(worlds).Select(file => Path.GetFileName(file)).Order(StringComparer.Ordinal)];
        const string Short = "world-s7-y300-c2-z4096", Long = "world-s7-y400-c2-z4096";
        try
        {
            foreach (string name in new[] { "-orogen.json.gz", "-orogen.hxw", "-orogen.state.gz", ".orogen" })
            {
                File.WriteAllText(Path.Combine(worlds, Short + name), name);
            }

            var source = new Continuation(Short + "-orogen.json.gz", 300, 400, Keep: false);
            Assert.False(WorldFiles.LosesForms(worlds, source, 400));
            File.WriteAllText(output, "longer");
            WorldFiles.PublishContinuation(worlds, output, source, 400, resumed: true);
            Assert.Equal(
                [Short + "-orogen.hxw", Short + "-orogen.state.gz", Short + ".orogen", Long + "-orogen.json.gz", Long + ".orogen"],
                Left());
        }
        finally
        {
            Directory.Delete(root, recursive: true);
        }
    }

    [Fact]
    public void AWorldSaysWhenContinuingItDeletesItsOtherForm()
    {
        string worlds = Directory.CreateTempSubdirectory("historia-forms-").FullName;
        try
        {
            File.WriteAllText(Path.Combine(worlds, "mine.json.gz"), "");
            var source = new Continuation("mine.json.gz", 300, 400, Keep: false);
            Assert.False(WorldFiles.LosesForms(worlds, source, 400));
            File.WriteAllText(Path.Combine(worlds, "mine.hxw"), "");
            Assert.True(WorldFiles.LosesForms(worlds, source, 400));
            Assert.False(WorldFiles.LosesForms(worlds, source with { Keep = true }, 400));
        }
        finally
        {
            Directory.Delete(worlds, recursive: true);
        }
    }

    [Fact]
    public void OnlyGeneratedNamesHaveAPlanet()
    {
        Assert.Equal("world-s42-y12-c2-z4096-ewp.orogen", WorldFiles.PlanetOf("world-s42-y12-c2-z4096-ewp-orogen.hxw"));
        Assert.Equal("world-s42-y12-c2-z4096-ewp.orogen", WorldFiles.PlanetOf(Orogen));
        foreach (string name in new[] { "../" + Orogen, "story.json", Orogen.Replace("-orogen", ""), "other-orogen.json.gz", Orogen + "\n" })
        {
            Assert.Null(WorldFiles.PlanetOf(name));
        }
    }

    [Theory]
    [InlineData("world-s1-y300-c8-z4096.json.gz", 400, false, "world-s1-y400-c8-z4096.json.gz")]
    [InlineData("story.json", 400, false, "story.json")]
    [InlineData("story.json", 400, true, "story-y400.json")]
    [InlineData("world-s1-y400-c8.json.gz", 400, true, "world-s1-y400-c8-y400.json.gz")]
    public void AContinuedWorldIsNamedForItsLength(string name, long years, bool apart, string expected) =>
        Assert.Equal(expected, WorldFiles.Continued(name, years, apart));

    [Theory]
    [InlineData("""{"seed":7}""", null)]
    [InlineData("""{"seed":7,"realWays":true}""", null)]
    [InlineData("""{"seed":18446744073709551615}""", "safe integer range")]
    [InlineData("""{"terrain":"raster:abc"}""", "External terrain")]
    [InlineData("""{"version":2}""", "no supported generation recipe")]
    [InlineData("""{"civs":65}""", "recorded civs")]
    [InlineData("""{"height":2048}""", "recorded world settings")]
    [InlineData("""{"reason":"custom climate"}""", "custom climate")]
    public void OnlyAWorldThatCanBeMadeAgainOffersIt(string changes, string? refused)
    {
        JsonNode c = JsonNode.Parse(changes)!;
        string Of(string name, string fallback) => c[name]?.ToJsonString() ?? fallback;
        string text = $$$"""
            {"schemaVersion": 69, "meta": {"seed": {{{Of("seed", "7")}}}, "startYear": 1, "yearsSimulated": 300, "engineVersion": "0.12.2",
            "generation": {"version": {{{Of("version", "1")}}}, "initialCivilizations": {{{Of("civs", "8")}}}, "terrainSource": {{{Of("terrain", "\"\"")}}},
            "realWays": {{{Of("realWays", "false")}}}, "unsupportedReason": {{{Of("reason", "null")}}} } },
            "world": {"name": "Uldar", "kind": "Moon", "width": 4096, "height": {{{Of("height", "4096")}}}, "eastWestPeriodic": false, "raster": {"width": 9} } }
            """;
        WorldHeader header = WorldHeader.Parse(text);
        Assert.Equal(("Uldar", "Moon", 4096L, 300L), (header.WorldName, header.Kind, header.Size, header.Years));
        if (refused is null)
        {
            Assert.Equal(new RunParams(7, 300, 8, 4096, false, c["realWays"] is not null), header.Rerun);
            Assert.Null(header.RerunReason);
        }
        else
        {
            Assert.Null(header.Rerun);
            Assert.Contains(refused, header.RerunReason);
        }
    }

    [Fact]
    public void ARunTellsItsProgressWithoutGrowing()
    {
        long now = 0;
        var run = new Run(new RunParams(1, 1000, 8, 4096, false), null, () => now);
        run.Say("building");
        run.Say("""progress {"phase":"land","resolution":2,"minHeight":0,"maxHeight":1,"height":"aa","biome":"bb"}""");
        for (int year = 0; year <= 500; year++)
        {
            now += 10;
            run.Say($$$"""progress {"phase":"history","year":{{{year}}},"end":1000,"realms":3,"settlements":9,"population":{{{year}}},"wars":0,"events":1,"headline":{"year":{{{year}}}},"towns":[[1,2]]}""");
        }

        JsonNode said = JsonNode.Parse(run.Report())!;
        JsonArray samples = said["samples"]!.AsArray();
        Assert.InRange(samples.Count, 80, 160);
        Assert.Equal("[0,0]", samples[0]!.ToJsonString());
        Assert.Equal("[500,500]", samples[^1]!.ToJsonString());
        Assert.Equal(6, said["headlines"]!.AsArray().Count);
        Assert.Equal(5000, (long)said["remainingMs"]!);
        Assert.Equal("[\"building\"]", said["log"]!.ToJsonString());
        Assert.True((bool)said["hasLand"]!);
        Assert.False(said.AsObject().ContainsKey("land"));

        // A census without a count says so, and is not a point of the curve.
        run.Say("""progress {"phase":"history","year":501,"end":1000,"realms":3,"settlements":9,"wars":0,"events":1}""");
        said = JsonNode.Parse(run.Report())!;
        Assert.True(said["census"]!.AsObject().ContainsKey("population"));
        Assert.Equal(samples.Count, said["samples"]!.AsArray().Count);

        run.Say("error: the sea took everything");
        Assert.Equal("the sea took everything", run.EngineError());
        run.Finish(RunStatus.Cancelled, "cancelled");
        run.Finish(RunStatus.Done);
        Assert.Equal(RunStatus.Cancelled, run.Status);
    }

    [Fact]
    public async Task OptionalLayersAreStagedOnlyWhenAnnounced()
    {
        const int pixels = 1024 * 512;
        string dir = Directory.CreateTempSubdirectory("historia-stage-").FullName;
        try
        {
            byte[] planes = new byte[pixels * 11], planet = ServerTests.Archive();
            byte[] ore = Enumerable.Repeat((byte)51, pixels).ToArray();
            byte[] rivers = Encoding.UTF8.GetBytes("""{"lines":[[0,1,2,3,4,5]]}""");
            Task<PlanetUpload> Stage(bool withOre, long riverBytes, params byte[][] parts) => PlanetUpload.StageAsync(
                new MemoryStream(parts.SelectMany(p => p).ToArray()), dir, 4096, withOre, riverBytes, null, default);

            PlanetUpload plain = await Stage(false, 0, planes, planet);
            Assert.Equal(
                """{"worldSize":4096,"height":{"file":"height.pgm","min":-12000,"max":12000,"seaLevel":0.5},"temperature":{"file":"temperature.pgm","min":-80,"max":60},"rainfall":{"file":"rainfall.pgm"},"water":{"file":"water.pgm"},"eastWestPeriodic":true}""",
                File.ReadAllText(plain.Terrain));
            Assert.Equal([0x80, 0x00], File.ReadAllBytes(Path.Combine(plain.Folder, "height.pgm"))[18..20]);
            Assert.Equal(planet, File.ReadAllBytes(plain.Planet));

            PlanetUpload rich = await Stage(true, rivers.Length, planes, ore, rivers, planet);
            Assert.Equal([0x33, 0x33], File.ReadAllBytes(Path.Combine(rich.Folder, "ore.pgm"))[18..20]);
            Assert.Equal(rivers, File.ReadAllBytes(Path.Combine(rich.Folder, "rivers.json")));

            foreach (string bad in new[] { "[[0,1,2,3,4]]", "[[0,1,2,3,4,65536]]", "[[\"a\",1,2,3,4,5]]", "7" })
            {
                byte[] lines = Encoding.UTF8.GetBytes($$"""{"lines":{{bad}}}""");
                await Assert.ThrowsAsync<BadRequestException>(() => Stage(false, lines.Length, planes, lines, planet));
            }

            await Assert.ThrowsAsync<BadRequestException>(() => Stage(true, 0, planes, planet));
            await Assert.ThrowsAsync<BadRequestException>(() => Stage(false, 0, planes, ore, planet));

            // A history that never came leaves the planet and the save before it as they were.
            string history = Path.Combine(dir, Orogen), saved = Path.Combine(dir, "a.orogen");
            File.WriteAllText(history, "previous history");
            File.WriteAllText(saved, "previous planet");
            Assert.Throws<FileNotFoundException>(() => plain.Publish(history, saved, replace: true));
            Assert.Equal("previous planet", File.ReadAllText(saved));
            Assert.Equal("previous history", File.ReadAllText(history));
            plain.Discard();
            rich.Discard();
            Assert.Empty(Directory.EnumerateDirectories(dir));
        }
        finally
        {
            Directory.Delete(dir, true);
        }
    }
}
