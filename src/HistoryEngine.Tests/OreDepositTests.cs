using Xunit;
using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Terrain;
using HistoryEngine.World;

namespace HistoryEngine.Tests;

/// <summary>A terrain can say where its ore is, and miners then go there and nowhere else.</summary>
public sealed class OreDepositTests
{
    private const int Size = 2048;
    private const int Pixels = 256;

    [Fact]
    public void AnOreLayerIsDeclaredAndCountsInTheDigest()
    {
        using var plain = new Plain(ore: null);
        using var bare = new Plain((_, _) => 0f);
        using var rich = new Plain(District);

        RasterTerrainSampler without = plain.Load();
        Assert.False(without.Supports(TerrainCapabilities.Ore));
        Assert.Null(without.Sample(700, 700).MeasuredOre);
        Assert.Equal(without.Sample(700, 700).GeologicActivity, without.Sample(700, 700).Ore);
        Assert.Null(without.OreReachedBy(without.Bounds, 0.1));

        RasterTerrainSampler with = rich.Load();
        Assert.True(with.Supports(TerrainCapabilities.Ore));
        Assert.NotEqual(bare.Load().Digest, with.Digest);
        Assert.True(with.Sample(704, 704).Ore > 0.85f);
        Assert.Equal(0f, with.Sample(1500, 1500).Ore);
    }

    [Fact]
    public void ASmallRichDistrictMakesOreCountryAndASingleRichPixelDoesNot()
    {
        // A region of 128 units is 16 pixels across: 26 of its 256 are a tenth of it.
        using var district = new Plain((c, r) => c is >= 34 and < 40 && r is >= 34 and < 40 ? 0.8f : 0f);
        using var pixel = new Plain((c, r) => c == 36 && r == 36 ? 1f : 0f);

        static List<Region> Regions(Plain plain, out long samples)
        {
            var counting = new CountingTerrainSampler(plain.Load());
            List<Region> regions = RegionGrid.Build(
                new TerrainAtlas(counting), 128, new EntityTable<Region>(EntityKind.Region));
            samples = counting.SampleCount;
            return regions;
        }

        List<Region> rich = Regions(district, out long withOre);
        Region there = Assert.Single(rich, r => r.OreRichness >= Specializations.OreThreshold);
        Assert.True(there.Bounds.Contains(290, 290));
        Assert.InRange(there.OreRichness, 0.79, 0.81);
        Assert.Equal(0.0, there.GeologicActivity);

        Assert.DoesNotContain(Regions(pixel, out _), r => r.OreRichness > 0.0);

        using var none = new Plain(ore: null);
        Regions(none, out long withoutOre);
        Assert.Equal(withoutOre, withOre);
    }

    [Fact]
    public void ABakedOreLayerReloads()
    {
        using var rich = new Plain(District);
        string copy = Path.Combine(rich.Directory, "copy");
        RasterTerrainSampler source = rich.Load();
        RasterTerrainSampler baked = RasterTerrainSampler.Load(TerrainRasterBake.Write(source, copy, Pixels));

        Assert.Equal(source.Capabilities, baked.Capabilities);
        for (int at = 8; at < Size; at += 120)
        {
            Assert.Equal(source.Sample(at, at).Ore, baked.Sample(at, at).Ore, 0.02f);
        }
    }

    [Fact]
    public void OreInAPlainDrawsMinersAndNeverShakes()
    {
        using var rich = new Plain((c, r) => ((c / 24) + (r / 24)) % 2 == 0 ? 0.9f : 0f);
        RasterTerrainSampler sampler = rich.Load();
        WorldConfig config = (TestWorlds.Small(seed: 11) with { Years = 200 }).WithTerrain(sampler);
        WorldState world = HistoryRun.Execute(config, sampler).World;

        var miners = world.Settlements
            .Where(s => s.Specialization == SettlementSpecialization.Mining || s.Site == SiteCharacter.Mine)
            .ToList();
        Assert.NotEmpty(miners);
        Assert.All(miners, s => Assert.True(
            world.Regions[s.RegionId].OreRichness >= Specializations.OreThreshold));

        Assert.All(world.Regions, r => Assert.True(r.GeologicActivity < 0.35));
        Assert.DoesNotContain(world.Chronicle.Events, e =>
            e.Data is not null && e.Data.Any(d => d.Value is "an eruption" or "an earthquake"));
    }

    private static float District(int column, int row) =>
        column is >= 70 and < 110 && row is >= 70 and < 110 ? 0.9f : 0f;

    /// <summary>Low, green country with no mountain anywhere, and ore where the test puts it.</summary>
    private sealed class Plain : IDisposable
    {
        public Plain(Func<int, int, float>? ore)
        {
            Directory = Path.Combine(Path.GetTempPath(), "historia-extera-ore-" + Guid.NewGuid().ToString("N"));
            System.IO.Directory.CreateDirectory(Directory);
            Write("height", (_, _) => 0.6f);
            Write("temperature", (_, _) => 0.5f);
            Write("rainfall", (_, _) => 0.55f);
            if (ore is not null) Write("ore", ore);

            File.WriteAllText(Path.Combine(Directory, "terrain.json"),
                $$"""
                {
                  "worldSize": {{Size}},
                  "height": { "file": "height.pgm", "min": -500, "max": 500, "seaLevel": 0.5 },
                  "temperature": { "file": "temperature.pgm", "min": 0, "max": 28 },
                  "rainfall": { "file": "rainfall.pgm" }{{(ore is null ? "" : ", \"ore\": { \"file\": \"ore.pgm\" }")}}
                }
                """);
        }

        public string Directory { get; }

        public RasterTerrainSampler Load() =>
            RasterTerrainSampler.Load(Path.Combine(Directory, "terrain.json"));

        public void Dispose() => System.IO.Directory.Delete(Directory, recursive: true);

        private void Write(string name, Func<int, int, float> value)
        {
            var values = new float[Pixels * Pixels];
            for (int i = 0; i < values.Length; i++) values[i] = value(i % Pixels, i / Pixels);
            Netpbm.WriteFile(Path.Combine(Directory, name + ".pgm"), new RasterGrid(Pixels, Pixels, values));
        }
    }
}
