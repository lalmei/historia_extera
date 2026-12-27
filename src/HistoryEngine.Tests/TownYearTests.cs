using HistoryEngine.Serialization;
using HistoryEngine.World;
using Xunit;

namespace HistoryEngine.Tests;

/// <summary>The year the export gives a town: how warm its seasons are and what they are called (#440).</summary>
public class TownYearTests
{
    private static readonly string[] North = { "Winter", "Spring", "Summer", "Autumn" };
    private static readonly string[] South = { "Summer", "Autumn", "Winter", "Spring" };

    [Fact]
    public void EveryTownHasTheYearOfItsOwnGround()
    {
        HistoryRun run = HistoryRun.Execute(TestWorlds.Standard());
        WorldState world = run.World;
        WorldExport export = run.ToExport();
        Assert.NotEmpty(export.Settlements);

        foreach (ExportSettlement town in export.Settlements)
        {
            ExportTownYear year = Assert.IsType<ExportTownYear>(town.Year);
            Region ground = world.Regions[town.RegionId];

            Assert.Equal(world.Config.Calendar.SeasonsPerYear, year.Warmth.Count);
            for (int season = 0; season < year.Warmth.Count; season++)
            {
                double warmth = Seasons.Warmth(
                    ground, season, year.Warmth.Count, world.Config.WorldSize, world.Config.Latitudes);
                Assert.Equal(warmth, year.Warmth[season], 0.051);
            }

            if (year.Seasons is not { } names) continue;

            bool north = ground.CenterZ < world.Config.WorldSize / 2;
            Assert.Equal(north ? North : South, names);
            Assert.True(year.Warmth[names.ToList().IndexOf("Winter")] < year.Warmth[names.ToList().IndexOf("Summer")]);
        }

        // Both kinds of ground are in this world, or the test says less than it seems to.
        Assert.Contains(export.Settlements, town => town.Year!.Seasons is null);
        Assert.Contains(export.Settlements, town => town.Year!.Seasons is not null);
    }
}
