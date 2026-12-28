using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Terrain;
using HistoryEngine.World;
using Xunit;

namespace HistoryEngine.Tests;

/// <summary>How long the seasons last where they fall, and what waits for them (#441).</summary>
public sealed class LocalYearTests
{
    private const int Size = 4096;

    /// <summary>Ground at a latitude, on a map from pole to pole.</summary>
    private static LocalYear At(double latitude, double temperature, double rainfall = 0.5) => LocalYear.Of(
        new Region(
            EntityId.Region(0), new TerrainBounds(0, (int)((90.0 - latitude) / 180.0 * Size) - 8, 16, 16), default, fertility: 0.5,
            meanHeight: 0.5, rainfall: rainfall, temperature: temperature, geologicActivity: 0.0, isLand: true, hasRiver: false,
            isCoastal: false, riverAccess: 0.0, harbourQuality: 0.0, ruggedness: 0.0),
        360, Size);

    [Fact]
    public void WinterIsLongerTowardsThePole()
    {
        int warm = At(35, 18).Days(SeasonKind.Winter), mild = At(48, 10).Days(SeasonKind.Winter),
            cold = At(62, 1).Days(SeasonKind.Winter), polar = At(80, -8).Days(SeasonKind.Winter);
        Assert.InRange(warm, 55, 65);
        Assert.True(warm < mild && mild < cold && cold < polar, $"{warm}, {mild}, {cold}, {polar}");
        Assert.Contains(At(80, -8).Parts, part => part.Kind == SeasonKind.Thaw);
        Assert.Equal(360, At(85, -25).Days(SeasonKind.Winter));
    }

    [Fact]
    public void TheSouthHasItsSeasonsHalfAYearLater()
    {
        LocalYear north = At(50, 10), south = At(-50, 10);
        Assert.Equal(4, north.Parts.Count);
        for (int day = 0; day < 360; day++)
        {
            Assert.InRange(Math.Abs(north.WarmthOn(day) - south.WarmthOn(day + 180)), 0.0, 0.2);
        }

        Assert.Equal(SeasonKind.Winter, north.On(0));
        Assert.Equal(SeasonKind.Spring, north.On(90));
        Assert.Equal(SeasonKind.Summer, south.On(0));
        Assert.Equal(SeasonKind.Autumn, south.On(90));
    }

    [Fact]
    public void TheRainsFollowTheSun()
    {
        Assert.Equal(new[] { SeasonKind.Rains }, At(1, 26, 0.9).Parts.Select(part => part.Kind));
        Assert.Equal(4, At(1, 26, 0.3).Parts.Count);

        LocalYear north = At(15, 26, 0.4), edge = At(21, 26, 0.3);
        Assert.Equal(2, north.Parts.Count);
        Assert.Equal(SeasonKind.Rains, north.On(200));
        Assert.Equal(SeasonKind.Dry, north.On(20));
        Assert.True(edge.Days(SeasonKind.Rains) < north.Days(SeasonKind.Rains));
        Assert.Equal(SeasonKind.Rains, At(-15, 26, 0.4).On(20));
        Assert.Equal(new[] { SeasonKind.Dry }, At(15, 28, 0.05).Parts.Select(part => part.Kind));
    }

    [Fact]
    public void EveryQuarterCloudedByRainStillLeavesOneOpen()
    {
        WorldState world = HistoryRun.Execute(TestWorlds.Small() with { Years = 1, Features = WorldFeatures.LocalSeasons }).World;
        foreach (Region region in world.Regions.Where(one => one.IsLand))
        {
            LocalYear year = LocalYear.Of(region, 360, world.Config.WorldSize, world.Config.Latitudes);
            bool thaws = Enumerable.Range(0, 360).Count(day => year.WarmthOn(day) >= Seasons.CampaignFloor) >= 180;
            if (thaws && year.Days(SeasonKind.Rains) > 0) Assert.InRange(Seasons.OpenSeasons(world, region), 1, 4);
        }
    }

    [Fact]
    public void WithoutTheOptionGroundOpensAsItAlwaysDid()
    {
        WorldState world = HistoryRun.Execute(TestWorlds.Small() with { Years = 1 }).World;
        foreach (Region region in world.Regions)
        {
            for (int season = 0; season < 4; season++)
            {
                Assert.Equal(
                    Seasons.Campaigning(region, season, 4, world.Config.WorldSize, world.Config.Latitudes), Seasons.Open(world, region, season));
            }
        }
    }
}
