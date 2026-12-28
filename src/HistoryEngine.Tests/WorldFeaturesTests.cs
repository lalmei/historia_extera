using HistoryEngine.Serialization;
using HistoryEngine.Systems;
using HistoryEngine.World;
using Xunit;

namespace HistoryEngine.Tests;

/// <summary>What every optional feature has to keep, whatever it does.</summary>
public sealed class WorldFeaturesTests
{
    private const WorldFeatures Everything = (WorldFeatures)((1L << 34) - 1);

    private static WorldConfig Small(WorldFeatures features) =>
        new() { Seed = 7, Years = 120, WorldSize = 2048, InitialCivilizations = 5, MapRasterResolution = 32, Features = features };

    [Fact]
    public void NamesReadBackAndUnknownOnesAreRefused()
    {
        Assert.Equal(Everything & ~(WorldFeatures.FreeLegends | WorldFeatures.FreePeoples), FeatureNames.Parse("all"));
        Assert.Equal(FeatureNames.All, FeatureNames.Of(Everything));
        Assert.Equal(WorldFeatures.Land | WorldFeatures.Ruins, FeatureNames.Parse("ruins, land"));
        Assert.Throws<FormatException>(() => FeatureNames.Parse("dragons"));
    }

    [Fact]
    public void AWorldWithoutFeaturesRunsTheUsualSystemsAndExportsNothingOfThem()
    {
        Assert.Equal(
            new Simulator().SystemOrderHash,
            new Simulator(Simulator.SystemsFor(Small(WorldFeatures.None))).SystemOrderHash);
        WorldExport export = HistoryRun.Execute(Small(WorldFeatures.None)).ToExport();
        Assert.Null(export.Features);
        Assert.Null(export.Meta.Generation.Features);
        Assert.DoesNotContain(export.Narration.Keys, key =>
            FeatureNames.Owner(Enum.Parse<Events.EventKind>(key.Split('.')[0])) != WorldFeatures.None);
    }

    [Fact]
    public void ThoseThatOnlyReadLeaveTheChronicleAlone()
    {
        WorldExport plain = HistoryRun.Execute(Small(WorldFeatures.None)).ToExport();
        WorldExport told = HistoryRun.Execute(Small(FeatureNames.ReadOnly)).ToExport();
        Assert.Equal(plain.Meta.SystemOrderHash, told.Meta.SystemOrderHash);
        Assert.Equal(
            plain.Events.Select(e => (e.Year, e.Kind)),
            told.Events.Where(e => FeatureNames.Owner(e.Kind) == WorldFeatures.None).Select(e => (e.Year, e.Kind)));
    }

    [Fact]
    public void AWorldWithEverythingRepeatsItselfAndCanBeContinued()
    {
        string whole = WorldExporter.Fingerprint(HistoryRun.Execute(Small(Everything)).ToExport());
        Assert.Equal(whole, WorldExporter.Fingerprint(HistoryRun.Execute(Small(Everything)).ToExport()));

        var world = WorldBuilder.Create(Small(Everything));
        var simulator = new Simulator(Simulator.SystemsFor(world.Config));
        simulator.Advance(world, 50);
        simulator.Run(world);
        Assert.Equal(whole, WorldExporter.Fingerprint(WorldExporter.Build(world, simulator, 0) with
        {
            Meta = HistoryRun.Execute(Small(Everything)).ToExport().Meta,
        }));
    }
}
