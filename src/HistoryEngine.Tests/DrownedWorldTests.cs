using HistoryEngine.Terrain;
using HistoryEngine.World;
using Xunit;

namespace HistoryEngine.Tests;

/// <summary>
/// A planet is not handed over as ready with nothing on it (#350): a drowned noise world has its
/// sea lowered, and a world that still cannot hold anybody fails at creation with a reason.
/// </summary>
public sealed class DrownedWorldTests
{
    /// <summary>The seed reported in #350: all ocean at every size the generator form offers.</summary>
    private const ulong ReportedSeed = 2710258877;

    /// <summary>Raises a little land, none of it habitable, and stays above the floor.</summary>
    private const ulong BarrenSeed = 31;

    private static WorldConfig Default(ulong seed, bool periodic = false, int civilizations = 8) => new()
    {
        Seed = seed,
        Years = 0,
        WorldSize = 4096,
        EastWestPeriodic = periodic,
        InitialCivilizations = civilizations,
    };

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void TheReportedSeedStandsOnLandAndSeatsItsCivilizations(bool periodic)
    {
        WorldConfig config = Default(ReportedSeed, periodic);
        var sampler = new ProceduralTerrainSampler(
            config.Seed, config.Bounds, config.Terrain, config.EastWestPeriodic);

        Assert.Equal(0.0, sampler.NaturalLandFraction);
        Assert.True(sampler.SeaLevelLowered);

        WorldState world = WorldBuilder.Create(config);

        double land = world.Regions.Count(r => r.IsLand) / (double)world.Regions.Count;
        Assert.InRange(land, 0.15, 0.40);
        Assert.Equal(config.InitialCivilizations, world.Civilizations.Count);
    }

    [Fact]
    public void LoweringTheSeaIsAPureFunctionOfTheSeed()
    {
        WorldConfig config = Default(ReportedSeed);
        var first = new ProceduralTerrainSampler(config.Seed, config.Bounds, config.Terrain);
        var second = new ProceduralTerrainSampler(config.Seed, config.Bounds, config.Terrain);

        Assert.Equal(first.SeaLevel, second.SeaLevel);
        Assert.Equal(first.Sample(1234, 2345), second.Sample(1234, 2345));
    }

    [Theory]
    [InlineData(1UL)]
    [InlineData(2UL)]
    [InlineData(7UL)]
    [InlineData(11UL)]
    [InlineData(42UL)]
    [InlineData(99UL)]
    public void AWorldThatRaisedLandKeepsTheSeaItAlwaysHad(ulong seed)
    {
        WorldConfig config = Default(seed);
        var sampler = new ProceduralTerrainSampler(config.Seed, config.Bounds, config.Terrain);

        Assert.True(sampler.NaturalLandFraction >= ProceduralTerrainSampler.MinimumLandFraction);

        // Exactly zero, not merely small: the subtraction must leave the field bit-for-bit as it
        // was, or every seed panel and the golden would drift.
        Assert.Equal(0.0, sampler.SeaLevel);
        Assert.False(sampler.SeaLevelLowered);
    }

    [Fact]
    public void LandWithNowhereToSettleRefusesToSeatAnybody()
    {
        var thrown = Assert.Throws<UninhabitableWorldException>(
            () => WorldBuilder.Create(Default(BarrenSeed)));

        Assert.Contains("Seed 31", thrown.Message);
        Assert.Contains("none is habitable", thrown.Message);
        Assert.Contains("another seed", thrown.Message);
    }

    [Fact]
    public void BarrenLandIsStillAWorldWhenNobodyWasAskedFor()
    {
        WorldState world = WorldBuilder.Create(Default(BarrenSeed, civilizations: 0));

        Assert.Contains(world.Regions, r => r.IsLand);
        Assert.Empty(world.Civilizations);
    }

    [Fact]
    public void ARasterDrawnAllOceanIsRefused()
    {
        var sampler = new Ocean(TerrainBounds.Square(1024));
        WorldConfig config = new()
        {
            Seed = 1,
            Years = 0,
            WorldSize = 1024,
            InitialCivilizations = 0,
            TerrainSource = "raster:drowned",
        };

        var thrown = Assert.Throws<UninhabitableWorldException>(
            () => WorldBuilder.Create(config, sampler));

        Assert.Contains("raster:drowned", thrown.Message);
        Assert.Contains("has no land", thrown.Message);
    }

    /// <summary>A backend whose every sample is sea floor: the raster an export went wrong on.</summary>
    private sealed class Ocean(TerrainBounds bounds) : ITerrainSampler
    {
        public TerrainBounds Bounds { get; } = bounds;

        public TerrainCapabilities Capabilities => TerrainCapabilities.Standard;

        public TerrainSample Sample(int x, int z) => new(
            Height: -400f,
            Temperature: 14f,
            Rainfall: 1f,
            GeologicActivity: 0f,
            ForestDensity: 0f,
            ShrubDensity: 0f,
            Water: WaterKind.Ocean);
    }
}
