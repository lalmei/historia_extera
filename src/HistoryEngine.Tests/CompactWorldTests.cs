using System.IO.Compression;
using System.Text;
using HistoryEngine.Serialization;
using HistoryEngine.World;
using Xunit;

namespace HistoryEngine.Tests;

/// <summary>
/// A compact world is the same document as its JSON, and never says anything the JSON does not.
/// </summary>
public sealed class CompactWorldTests : IDisposable
{
    /// <summary>
    /// A document made of everything that could go wrong: numbers too long to take apart, texts
    /// that are nearly ids, rows that differ in kind or in the order of their fields. The viewer
    /// reads the same two files.
    /// </summary>
    private static readonly string Shared =
        Path.Combine(EngineSource.Root, "..", "..", "testdata", "compact-world");

    private readonly string _directory = Directory.CreateTempSubdirectory("historia-compact-").FullName;

    public void Dispose() => Directory.Delete(_directory, recursive: true);

    private string At(string name) => Path.Combine(_directory, name);

    [Fact]
    public void AWorldComesBackByteForByteAndMuchSmaller()
    {
        WorldExport export = HistoryRun.Execute(TestWorlds.Small()).ToExport();
        WrittenFile gzipped = WorldFile.Write(At("world.json.gz"), export);
        WrittenFile compact = WorldFile.Write(At("world.hxw"), export);

        string json = WorldExporter.ToJson(export);
        Assert.Equal(json, WorldFile.Read(At("world.hxw")));
        Assert.Equal(
            WorldExporter.Fingerprint(export),
            WorldExporter.Fingerprint(WorldExporter.FromJson(WorldFile.Read(At("world.hxw")))));

        Assert.Equal(gzipped.DocumentBytes, compact.DocumentBytes);
        Assert.True(compact.FileBytes * 3 < gzipped.FileBytes * 2, $"{compact.FileBytes} against {gzipped.FileBytes}");
    }

    [Fact]
    public void EverythingAwkwardComesBackByteForByte()
    {
        string json = File.ReadAllText(Shared + ".json");
        WorldFile.Write(At("awkward.hxw"), json);
        Assert.Equal(json, WorldFile.Read(At("awkward.hxw")));
        Assert.Equal(json, WorldFile.Read(Shared + ".hxw"));
    }

    [Fact]
    public void TheSameDocumentIsAlwaysWrittenTheSameWay()
    {
        // The columns, not the gzip around them, which is the platform's own.
        WorldFile.Write(At("again.hxw"), File.ReadAllText(Shared + ".json"));
        Assert.Equal(Inflated(Shared + ".hxw"), Inflated(At("again.hxw")));
    }

    [Fact]
    public void TheWritingDoesNotDependOnHowTheJsonArrives()
    {
        byte[] json = File.ReadAllBytes(Shared + ".json");
        byte[][] written = new[] { 1, 7, 4096, json.Length }.Select(piece =>
        {
            using var made = new MemoryStream();
            using var writer = new CompactWorldWriter(made);
            for (int at = 0; at < json.Length; at += piece) writer.Write(json.AsSpan(at, Math.Min(piece, json.Length - at)));
            writer.Finish();
            return made.ToArray();
        }).ToArray();

        Assert.All(written, one => Assert.Equal(written[0], one));
    }

    [Fact]
    public void AReaderIsGivenOnlyTheSectionsItAsksFor()
    {
        using Stream stream = WorldFile.OpenRead(Shared + ".hxw", new HashSet<string> { "alone", "ids" });
        using var reader = new StreamReader(stream);
        Assert.Equal("""{"alone":"civ:0","ids":["fig:0","fig:999999999"]}""", reader.ReadToEnd());
    }

    [Fact]
    public void AHistoryIsReadBackWithoutDecodingTheRestOfTheWorld()
    {
        WorldFile.Write(At("whole.hxw"), """{"events":[{"id":1},{"id":2}],"figures":["one","two","three"]}""");
        byte[] columns = Inflated(At("whole.hxw"));
        columns.AsSpan(columns.Length - 8).Fill(0xFF);
        using (var packed = new GZipStream(File.Create(At("damaged.hxw")), CompressionLevel.Fastest)) packed.Write(columns);
        Assert.ThrowsAny<Exception>(() => WorldFile.Read(At("damaged.hxw")));

        int rows = 0;
        WorldReader.Read(At("damaged.hxw"), new[] { "events" }, (string _, ref System.Text.Json.Utf8JsonReader json) =>
        {
            json.TrySkip();
            rows++;
            return true;
        });
        Assert.Equal(2, rows);
    }

    [Fact]
    public void ConvertingMakesTheFolderItWritesInto()
    {
        string there = Path.Combine(_directory, "new", "folder", "world.json");
        WorldFile.Convert(Shared + ".hxw", there);
        Assert.Equal(File.ReadAllBytes(Shared + ".json"), File.ReadAllBytes(there));
    }

    [Fact]
    public void ConvertingChangesTheFormAndNothingElse()
    {
        WorldFile.Convert(Shared + ".hxw", At("plain.json"));
        WorldFile.Convert(At("plain.json"), At("packed.json.gz"));
        WorldFile.Convert(At("packed.json.gz"), At("back.hxw"));
        Assert.Equal(File.ReadAllBytes(Shared + ".json"), File.ReadAllBytes(At("plain.json")));
        Assert.Equal(Inflated(Shared + ".hxw"), Inflated(At("back.hxw")));
    }

    [Fact]
    public void ADamagedFileIsRefusedAndNeverReadAsSomethingElse()
    {
        byte[] whole = Inflated(Shared + ".hxw");
        string json = File.ReadAllText(Shared + ".json");
        for (int cut = 4; cut < whole.Length; cut += 13)
        {
            Assert.ThrowsAny<IOException>(() => Read(whole[..cut]));
        }

        byte[] newer = (byte[])whole.Clone();
        newer[3]++;
        Assert.Throws<InvalidDataException>(() => Read(newer));
        Assert.Equal(json, Read(whole));

        static string Read(byte[] bytes)
        {
            using var reader = new StreamReader(new CompactWorldReader(new MemoryStream(bytes)), Encoding.UTF8);
            try
            {
                return reader.ReadToEnd();
            }
            catch (InvalidDataException cause)
            {
                // One family for the caller, whichever way the bytes gave out.
                throw cause.Message.Contains("form this engine") ? cause : new IOException(cause.Message, cause);
            }
        }
    }

    [Theory]
    [InlineData("")]
    [InlineData("[1]")]
    [InlineData("{\"a\":1")]
    public void OnlyAWholeObjectCanBeWritten(string json)
    {
        Assert.ThrowsAny<Exception>(() => WorldFile.Write(At("bad.hxw"), json));
        Assert.Empty(Directory.GetFiles(_directory));
    }

    [Theory]
    [InlineData("world.hxw", "world.state.gz")]
    [InlineData("world.json.gz", "world.state.gz")]
    [InlineData("world.json", "world.state.gz")]
    public void TheStateIsNamedForTheWorldWhateverItsForm(string world, string state) =>
        Assert.Equal(state, WorldStateFile.PathFor(world));

    [Fact]
    public void ACompactWorldCanBeCarriedOn()
    {
        WorldConfig config = TestWorlds.Small();
        HistoryRun first = HistoryRun.Execute(config);
        WorldFile.Write(At("world.hxw"), first.ToExport());
        first.SaveState(At("world.hxw"));

        HistoryRun longer = HistoryRun.Continue(At("world.hxw"), config.Years + 20);
        Assert.Equal(
            WorldExporter.Fingerprint(HistoryRun.Execute(config with { Years = config.Years + 20 }).ToExport()),
            WorldExporter.Fingerprint(longer.ToExport()));
    }

    private static byte[] Inflated(string path)
    {
        using var stream = new GZipStream(File.OpenRead(path), CompressionMode.Decompress);
        using var bytes = new MemoryStream();
        stream.CopyTo(bytes);
        return bytes.ToArray();
    }
}
