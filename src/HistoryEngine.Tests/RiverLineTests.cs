using System.Text;
using HistoryEngine.Entities;
using HistoryEngine.Terrain;
using HistoryEngine.World;
using Xunit;

namespace HistoryEngine.Tests;

/// <summary>A terrain can bring its own rivers, and say whether it goes round.</summary>
public sealed class RiverLineTests
{
    private const int Size = 2048;

    /// <summary>
    /// Two rivers meet and run south to the sea, a third ends in dry country, and a brook is too
    /// thin to count. Positions are in hydrology cells, 64 units each.
    /// </summary>
    private static readonly double[][] Rivers =
    {
        Line(9000, (5, 4), (5, 8), (8, 11)),
        Line(8000, (12, 6), (11, 9), (8, 11)),
        Line(20000, (8, 11), (8, 26), (8, 30)),
        Line(12000, (20, 5), (25, 5), (25, 9)),
        Line(300, (28, 20), (28, 26), (28, 30)),
    };

    [Fact]
    public void ARiverKeepsItsCourseItsMeetingAndItsMouth()
    {
        using var set = new RiverSet(Rivers);
        RasterTerrainSampler sampler = set.Load();
        Assert.True(sampler.Supports(TerrainCapabilities.Rivers));

        Hydrology water = new TerrainAtlas(sampler).Hydrology;

        for (int j = 11; j < 28; j++) Assert.True(water.IsRiver(8 * 64, j * 64), $"no river at row {j}");
        Assert.True(water.IsConfluence(8 * 64, 11 * 64));
        Assert.Equal(1, Cells(water, water.IsConfluence));

        // The sea begins at row 28, so the mouth is the last cell of land.
        Assert.True(water.IsEstuary(8 * 64, 27 * 64));
        Assert.Equal(1, Cells(water, water.IsEstuary));

        // The inland river ends where its line ends, and nothing carries it on.
        Assert.True(water.IsRiver(25 * 64, 9 * 64));
        Assert.False(water.IsRiver(25 * 64, 11 * 64));

        Assert.Equal(1.0, water.FlowAt(8 * 64, 20 * 64), 3);
        Assert.InRange(water.FlowAt(22 * 64, 5 * 64), 0.35, 0.37);
    }

    [Fact]
    public void OnlyCellsWithALineAreRiversAndNoneIsInTheSea()
    {
        // One short river: far fewer cells than the four percent a derived network takes.
        using var set = new RiverSet(new[] { Line(5000, (10, 24), (10, 31)) });
        Hydrology water = new TerrainAtlas(set.Load()).Hydrology;

        Assert.Equal(4, water.RiverNodeCount);
        Assert.False(water.IsRiver(10 * 64, 29 * 64));
        Assert.Equal(0.0, water.FlowAt(10 * 64, 30 * 64));
    }

    [Fact]
    public void AWindingRiverHasNoMeeting()
    {
        var bends = new List<(double, double)>();
        for (int k = 0; k <= 40; k++) bends.Add((10 + (k % 4 is 1 or 2 ? 1.2 : 0.0), 2 + (k * 0.6)));

        using var set = new RiverSet(new[] { Line(30000, bends.ToArray()) });
        Hydrology water = new TerrainAtlas(set.Load()).Hydrology;

        Assert.True(water.RiverNodeCount > 20);
        Assert.Equal(0, Cells(water, water.IsConfluence));
    }

    [Fact]
    public void TheDrawnPiecesFollowTheLineAndLeaveTheBrookOut()
    {
        using var set = new RiverSet(Rivers);
        List<Hydrology.RiverSegment> pieces =
            new TerrainAtlas(set.Load()).Hydrology.RiverSegments().ToList();

        Assert.Equal(8, pieces.Count);
        Assert.Contains(pieces, p => p.FromX == 5 * 64 && p.FromZ == 8 * 64 && p.ToX == 8 * 64 && p.ToZ == 11 * 64);
        Assert.DoesNotContain(pieces, p => p.FromX == 28 * 64);
        Assert.All(pieces, p => Assert.InRange(p.Strength, 0.1, 1.0));
    }

    [Fact]
    public void ARiverCrossesTheSeamOfARoundMapAndStopsAtTheEdgeOfAFlatOne()
    {
        double[][] across = { Line(30000, (30, 10), (31, 10), (0.5, 10), (3, 10)) };

        using var round = new RiverSet(across, topology: true);
        Hydrology water = new TerrainAtlas(round.Load(), eastWestPeriodic: true).Hydrology;
        Assert.True(water.IsRiver(31 * 64, 640) && water.IsRiver(0, 640) && water.IsRiver(2 * 64, 640));
        List<Hydrology.RiverSegment> pieces = water.RiverSegments().ToList();
        Assert.Contains(pieces, p => p.ToX == Size);
        Assert.Contains(pieces, p => p.FromX == 0);
        Assert.All(pieces, p => Assert.True(Math.Abs(p.ToX - p.FromX) < 200));

        using var flat = new RiverSet(across, topology: false);
        List<Hydrology.RiverSegment> cut = new TerrainAtlas(flat.Load()).Hydrology.RiverSegments().ToList();
        Assert.Equal(2, cut.Count);
        Assert.All(cut, p => Assert.True(Math.Abs(p.ToX - p.FromX) < 200));
    }

    [Fact]
    public void BakingCarriesTheRiversAndTheTopology()
    {
        using var set = new RiverSet(Rivers, topology: true);
        RasterTerrainSampler source = set.Load();
        string copy = Path.Combine(set.Directory, "copy");
        RasterTerrainSampler baked = RasterTerrainSampler.Load(TerrainRasterBake.Write(source, copy, 64));

        Assert.Equal(source.Capabilities, baked.Capabilities);
        Assert.True(baked.EastWestPeriodic);
        Assert.Equal(
            new TerrainAtlas(source).Hydrology.RiverSegments(),
            new TerrainAtlas(baked).Hydrology.RiverSegments());
    }

    [Fact]
    public void ASetWithoutLinesDerivesItsRivers()
    {
        using var set = new RiverSet(rivers: null);
        RasterTerrainSampler sampler = set.Load();

        Assert.False(sampler.Supports(TerrainCapabilities.Rivers));
        Assert.Null(sampler.EastWestPeriodic);
        Assert.True(new TerrainAtlas(sampler).Hydrology.RiverNodeCount > 0);
    }

    [Fact]
    public void AFlatMapRefusesToWrapAndARoundOneMayStayFlat()
    {
        using var flat = new RiverSet(Rivers, topology: false);
        RasterTerrainSampler sampler = flat.Load();
        WorldConfig wrapped = (TestWorlds.Small(11) with { EastWestPeriodic = true }).WithTerrain(sampler);
        var refusal = Assert.Throws<InvalidOperationException>(() => WorldBuilder.Create(wrapped, sampler));
        Assert.Equal("This terrain is declared flat and cannot wrap from east to west.", refusal.Message);

        using var round = new RiverSet(Rivers, topology: true);
        RasterTerrainSampler other = round.Load();
        WorldBuilder.Create(TestWorlds.Small(11).WithTerrain(other), other);
    }

    [Fact]
    public void ARoundMapNeedsEdgesThatMeet()
    {
        using var torn = new RiverSet(Rivers, topology: true, tilt: 900);
        var refusal = Assert.Throws<InvalidOperationException>(() => torn.Load());
        Assert.Equal("The east and west edges of this terrain do not meet.", refusal.Message);

        using var silent = new RiverSet(Rivers, topology: null, tilt: 900);
        silent.Load();
    }

    [Theory]
    [InlineData("{\"lines\":[[1,2,3]]}")]
    [InlineData("{\"lines\":[[1,2,3,4,5]]}")]
    [InlineData("{\"lines\":[[1,2,3,4,5,70000]]}")]
    [InlineData("{\"rivers\":[]}")]
    [InlineData("[")]
    public void AMalformedRiverFileIsNamed(string content)
    {
        var refusal = Assert.Throws<FormatException>(
            () => RiverLineFile.Read(Encoding.UTF8.GetBytes(content), "rivers.json"));
        Assert.Contains("rivers.json", refusal.Message);
    }

    private static int Cells(Hydrology water, Func<int, int, bool> has)
    {
        int count = 0;
        for (int z = 0; z <= Size; z += 64)
        {
            for (int x = 0; x <= Size; x += 64)
            {
                if (has(x, z)) count++;
            }
        }

        return count;
    }

    /// <summary>One width all along, then positions in cells.</summary>
    private static double[] Line(int width, params (double X, double Z)[] points) =>
        points.SelectMany(p => new[] { p.X, p.Z, width }).ToArray();

    /// <summary>Rolling country with a sea along the south, from row 28 of the hydrology grid.</summary>
    private sealed class RiverSet : IDisposable
    {
        public RiverSet(double[][]? rivers, bool? topology = null, double tilt = 0)
        {
            Directory = Path.Combine(Path.GetTempPath(), "historia-extera-rivers-" + Guid.NewGuid().ToString("N"));
            System.IO.Directory.CreateDirectory(Directory);

            const int pixels = 64;
            var values = new float[pixels * pixels];
            for (int i = 0; i < values.Length; i++)
            {
                int column = i % pixels;
                int row = i / pixels;
                double z = row * (Size - 1) / (double)(pixels - 1);
                double hill = Math.Abs((column % 16) - 8) * 5;
                double metres = z >= (27.5 * 64) ? -100 : 150 + ((pixels - row) * 4) + hill + (tilt * column / pixels);
                values[i] = (float)((metres + 2000) / 4000);
            }

            Netpbm.WriteFile(Path.Combine(Directory, "height.pgm"), new RasterGrid(pixels, pixels, values));

            string manifest = $"{{\"worldSize\":{Size},"
                + "\"height\":{\"file\":\"height.pgm\",\"min\":-2000,\"max\":2000,\"seaLevel\":0.5}";
            if (rivers is not null)
            {
                RiverLine[] lines = rivers.Select(Quantise).ToArray();
                File.WriteAllBytes(Path.Combine(Directory, "rivers.json"), RiverLineFile.Write(lines));
                manifest += ",\"rivers\":\"rivers.json\"";
            }

            if (topology is bool wraps) manifest += ",\"eastWestPeriodic\":" + (wraps ? "true" : "false");
            File.WriteAllText(Path.Combine(Directory, "terrain.json"), manifest + "}");
        }

        public string Directory { get; }

        public RasterTerrainSampler Load() =>
            RasterTerrainSampler.Load(Path.Combine(Directory, "terrain.json"));

        public void Dispose() => System.IO.Directory.Delete(Directory, recursive: true);

        private static RiverLine Quantise(double[] line) => new(line
            .Select((v, k) => k % 3 == 2 ? (ushort)v : (ushort)Math.Round(v * 64 / (Size - 1) * RiverLine.Full))
            .ToArray());
    }
}
