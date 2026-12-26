using System.Reflection;
using HistoryEngine.Peoples;
using HistoryEngine.Serialization;
using HistoryEngine.Terrain;
using HistoryEngine.World;
using Xunit;

namespace HistoryEngine.Tests;

/// <summary>
/// A history that is put down and picked up again has to be the history that was never put down.
/// </summary>
/// <remarks>
/// <see cref="DeterminismTests.SplittingARunDoesNotChangeIt"/> interrupts a run in memory. These
/// take it through the disk, where the entities come from one file, the chronicle from another,
/// and everything derived is worked out again. The comparison is always the whole export, because
/// a resumed run that has lost one memory of one dead king is a different world.
/// </remarks>
public sealed class ContinuationTests : IDisposable
{
    private readonly string _directory =
        Directory.CreateTempSubdirectory("historia-continue-").FullName;

    public void Dispose() => Directory.Delete(_directory, recursive: true);

    [Theory]
    [InlineData(42UL, 120, 300)]
    [InlineData(7UL, 1, 220)]
    [InlineData(11UL, 299, 300)]
    public void AContinuedHistoryIsTheUninterruptedOne(ulong seed, int first, int whole)
    {
        WorldConfig config = TestWorlds.Standard(seed) with { Years = whole };
        string expected = WorldExporter.ToJson(HistoryRun.Execute(config).ToExport());

        string path = Save(HistoryRun.Execute(config with { Years = first }), "world.json.gz");
        HistoryRun continued = HistoryRun.Continue(path, whole);

        AssertSame(expected, WorldExporter.ToJson(continued.ToExport()));
    }

    [Fact]
    public void ItCanBeContinuedAgainAndAcrossAWrappedWorld()
    {
        WorldConfig config = TestWorlds.Standard(3) with { Years = 240, EastWestPeriodic = true };
        string expected = WorldExporter.ToJson(HistoryRun.Execute(config).ToExport());

        string path = Save(HistoryRun.Execute(config with { Years = 60 }), "world.json");
        Save(HistoryRun.Continue(path, 150), "world.json");

        AssertSame(expected, WorldExporter.ToJson(HistoryRun.Continue(path, 240).ToExport()));
    }

    /// <summary>
    /// A route's ways are part of what is saved, before and after its ships reach the high sea.
    /// </summary>
    [Theory]
    [InlineData(11UL, 120, false)]
    [InlineData(11UL, 270, false)]
    [InlineData(3UL, 120, true)]
    public void AContinuedWorldKeepsItsRealWays(ulong seed, int first, bool periodic)
    {
        WorldConfig config = TestWorlds.Standard(seed) with { RealWays = true, EastWestPeriodic = periodic };
        string expected = WorldExporter.ToJson(HistoryRun.Execute(config).ToExport());
        Assert.Contains("\"ways\":", expected);

        string path = Save(HistoryRun.Execute(config with { Years = first }), "world.json.gz");

        AssertSame(expected, WorldExporter.ToJson(HistoryRun.Continue(path, 300).ToExport()));
    }

    /// <summary>What an author wrote is dated against the last year, so there is no rest to carry on with.</summary>
    [Fact]
    public void AWorldWithAuthoredPeoplesIsNotSavedToBeContinued()
    {
        string folder = Path.Combine(_directory, "pack");
        Directory.CreateDirectory(folder);
        File.WriteAllText(Path.Combine(folder, PeoplePack.FileName),
            """{"format":1,"peoples":[{"id":"a","name":"Aans","appears":40,"homeland":{"x":900,"z":1000}}]}""");
        PeoplePack pack = PeoplePack.Load(folder);
        HistoryRun run = HistoryRun.Execute(
            new WorldConfig { Seed = 42, Years = 50, WorldSize = 2048, MapRasterResolution = 32 }.WithPeoples(pack),
            peoples: pack);

        Assert.False(run.CanContinue);
        Assert.Throws<NotSupportedException>(() => run.SaveState(Path.Combine(_directory, "world.json.gz")));
    }

    /// <summary>The rasters behind a run are usually gone by the time it is continued.</summary>
    [Fact]
    public void TerrainFromFilesTravelsWithTheState()
    {
        string rasters = Path.Combine(_directory, "rasters");
        var noise = new ProceduralTerrainSampler(5, TerrainBounds.Square(2048), new TerrainSettings());
        RasterTerrainSampler ground =
            RasterTerrainSampler.Load(TerrainRasterBake.Write(noise, rasters, 128));

        WorldConfig config = (TestWorlds.Small(5) with { Years = 120 }).WithTerrain(ground);
        string expected = WorldExporter.ToJson(HistoryRun.Execute(config, ground).ToExport());

        string path = Save(HistoryRun.Execute(config with { Years = 50 }, ground), "world.json.gz");
        Directory.Delete(rasters, recursive: true);

        AssertSame(expected, WorldExporter.ToJson(HistoryRun.Continue(path, 120).ToExport()));
    }

    /// <summary>Stopping early gives the shorter history, not a truncated longer one.</summary>
    [Fact]
    public void AStoppedRunIsAFinishedShorterHistory()
    {
        WorldConfig config = TestWorlds.Standard() with { Years = 300 };
        string shorter = WorldExporter.ToJson(HistoryRun.Execute(config with { Years = 90 }).ToExport());
        string whole = WorldExporter.ToJson(HistoryRun.Execute(config).ToExport());

        // The world stands on the year it will simulate next, so 91 means ninety are done.
        HistoryRun stopped = HistoryRun.Execute(config, null, world => world.Year < 91);

        AssertSame(shorter, WorldExporter.ToJson(stopped.ToExport()));

        string path = Save(stopped, "world.json.gz");
        AssertSame(whole, WorldExporter.ToJson(HistoryRun.Continue(path, 300).ToExport()));
    }

    /// <summary>
    /// Nobody in a world may know when its record stops.
    /// </summary>
    /// <remarks>
    /// Prophecies did. One naming a year past the end was set aside at once, so a comet that came
    /// back early refuted it in a long run and was ignored in a short one, and the two histories
    /// parted years before either ended.
    /// </remarks>
    [Fact]
    public void TheLengthOfARunDoesNotChangeWhatHappensInIt()
    {
        foreach (ulong seed in new ulong[] { 1, 7, 42, 99 })
        {
            WorldConfig config = TestWorlds.Standard(seed);
            WorldState planned = WorldBuilder.Create(config with { Years = 900 });
            new Systems.Simulator().Advance(planned, 300);
            WorldState shorter = HistoryRun.Execute(config with { Years = 300 }).World;

            Assert.Equal(shorter.Chronicle.Count, planned.Chronicle.Count);
            for (int i = 0; i < shorter.Chronicle.Count; i++)
            {
                Assert.Equal(
                    shorter.Chronicle.Events[i].Signature(), planned.Chronicle.Events[i].Signature());
            }
        }
    }

    /// <summary>What was sampled is in both files, so drawing the map early could show in either.</summary>
    [Fact]
    public void BeingWatchedDoesNotChangeTheWorldOrItsState()
    {
        WorldConfig config = TestWorlds.Standard() with { Years = 60 };
        HistoryRun alone = HistoryRun.Execute(config);
        ExportRaster? shown = null;
        HistoryRun watched = HistoryRun.Execute(config, null, world =>
        {
            shown ??= TerrainRaster.Preview(world, config.MapRasterResolution);
            return true;
        });

        WorldExport export = watched.ToExport();
        Assert.Equal(export.World.Raster.Height, shown!.Height);
        AssertSame(WorldExporter.ToJson(alone.ToExport()), WorldExporter.ToJson(export));

        string first = WorldStateFile.PathFor(Save(alone, "alone.json.gz"));
        string second = WorldStateFile.PathFor(Save(watched, "watched.json.gz"));
        Assert.Equal(File.ReadAllBytes(first), File.ReadAllBytes(second));
    }

    [Fact]
    public void StreamingWritesTheSameBytes()
    {
        HistoryRun run = HistoryRun.Execute(TestWorlds.Small());
        string path = Path.Combine(_directory, "world.json.gz");

        WrittenFile written = WorldFile.Write(path, run.ToStreamedExport());

        string expected = WorldExporter.ToJson(run.ToExport());
        AssertSame(expected, WorldFile.Read(path));
        Assert.Equal(System.Text.Encoding.UTF8.GetByteCount(expected), written.DocumentBytes);
        Assert.Equal(new[] { path }, Directory.GetFiles(_directory));
    }

    [Fact]
    public void AFailedWriteLeavesThePreviousWorldAlone()
    {
        string path = Path.Combine(_directory, "world.json.gz");
        WorldFile.Write(path, "{\"schemaVersion\":1}");

        Assert.Throws<IOException>(() => WorldFile.Write(
            path, System.IO.Compression.CompressionLevel.Fastest, _ => throw new IOException("disk full")));

        Assert.Equal("{\"schemaVersion\":1}", WorldFile.Read(path));
        Assert.Equal(new[] { path }, Directory.GetFiles(_directory));
    }

    [Fact]
    public void StateIsRefusedUnlessItBelongsToTheWorldBesideIt()
    {
        WorldConfig config = TestWorlds.Small();
        string path = Save(HistoryRun.Execute(config), "world.json.gz");
        string state = WorldStateFile.PathFor(path);

        WorldFile.Write(path, HistoryRun.Execute(TestWorlds.Small(8)).ToExport());
        Assert.Contains(
            "different copy",
            Assert.Throws<StateUnavailableException>(() => HistoryRun.Continue(path, 90)).Message);

        File.WriteAllBytes(state, File.ReadAllBytes(state)[..200]);
        Assert.Throws<StateUnavailableException>(() => HistoryRun.Continue(path, 90));

        File.Delete(state);
        Assert.Throws<StateUnavailableException>(() => HistoryRun.Continue(path, 90));
    }

    [Fact]
    public void ContinuingHasToGoForward()
    {
        string path = Save(HistoryRun.Execute(TestWorlds.Small()), "world.json.gz");
        Assert.Throws<ArgumentOutOfRangeException>(() => HistoryRun.Continue(path, 60));
    }

    [Theory]
    [InlineData("a/world.json", "a/world.state.gz")]
    [InlineData("a/world.json.gz", "a/world.state.gz")]
    public void StateSitsBesideItsWorld(string world, string state) =>
        Assert.Equal(state, WorldStateFile.PathFor(world));

    /// <summary>The list of what is worked out again must not name fields that no longer exist.</summary>
    [Fact]
    public void EverythingLeftOutOfTheStateIsStillAField()
    {
        var rebuilt = (string[])typeof(WorldStateFile)
            .GetField("Rebuilt", BindingFlags.NonPublic | BindingFlags.Static)!.GetValue(null)!;
        IEnumerable<string> fields = StateGraph.FieldsOf(typeof(WorldState)).Select(field => field.Name);

        Assert.Empty(rebuilt.Except(fields));
    }

    private string Save(HistoryRun run, string name)
    {
        string path = Path.Combine(_directory, name);

        // World first, as the CLI does it. Exporting draws the map, which samples terrain, and
        // none of that may find its way into the state.
        WorldFile.Write(path, run.ToStreamedExport());
        run.SaveState(path);
        return path;
    }

    /// <summary>Points at the first difference, since the whole documents run to megabytes.</summary>
    private static void AssertSame(string expected, string actual)
    {
        if (expected == actual) return;

        int at = 0;
        while (at < expected.Length && at < actual.Length && expected[at] == actual[at]) at++;
        int from = Math.Max(0, at - 200);
        string Around(string text) => text.Substring(from, Math.Min(400, text.Length - from));
        Assert.Fail($"The histories part at character {at}:\n  {Around(expected)}\n\n  {Around(actual)}");
    }
}
