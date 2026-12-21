using HistoryEngine.Entities;
using HistoryEngine.Serialization;
using HistoryEngine.World;
using Xunit;

namespace HistoryEngine.Tests;

public sealed class CraftSupplyHistoryTests
{
    [Fact]
    public void OnlyChangesAreRecordedAndEqualShortfallCanHideAChangeOfCraft()
    {
        var history = new CraftSupplyHistory();
        Craft[] requirements = Specializations.RequiredCrafts(SettlementSpecialization.Mining);
        const SettlementSpecialization trade = SettlementSpecialization.Mining;

        history.Observe(1, trade, new(requirements, 1), 80);
        history.Observe(2, trade, new(requirements, 1), 160);
        history.Observe(3, trade, new(requirements, 2), 240);
        history.Observe(4, trade, new(requirements, 0), 200);

        Assert.Collection(
            history.Changes!,
            initial =>
            {
                Assert.Equal(1, initial.Year);
                Assert.True(initial.InitialShortage);
                Assert.Equal(new[] { Craft.Smith }, initial.Unavailable);
                Assert.Null(initial.BecameUnavailable);
                Assert.Equal(100, initial.TradeSupportWithoutChange, 9);
            },
            swap =>
            {
                Assert.Equal(3, swap.Year);
                Assert.Equal(new[] { Craft.Smith }, swap.BecameAvailable);
                Assert.Equal(new[] { Craft.CharcoalBurner }, swap.BecameUnavailable);
                Assert.Equal(swap.TradeSupport, swap.TradeSupportWithoutChange, 9);
            },
            restored =>
            {
                Assert.Equal(4, restored.Year);
                Assert.Null(restored.Unavailable);
                Assert.Equal(new[] { Craft.CharcoalBurner }, restored.BecameAvailable);
                Assert.Equal(160, restored.TradeSupportWithoutChange, 9);
            });
    }

    [Fact]
    public void PopulationStepsExportTheObservedLossesAndRecoveries()
    {
        // Seed 11 reaches a craft loss while the affected town still has some trade traffic.
        WorldExport export = HistoryRun.Execute(TestWorlds.Standard(11)).ToExport();
        CraftSupplyChange[] rows = export.Settlements
            .SelectMany(settlement => settlement.CraftSupplyChanges ?? Array.Empty<CraftSupplyChange>())
            .ToArray();

        Assert.Contains(rows, change => change.BecameUnavailable is { Count: > 0 }
            && change.TradeSupport < change.TradeSupportWithoutChange);
        Assert.Contains(rows, change => change.BecameAvailable is { Count: > 0 }
            && change.TradeSupport > change.TradeSupportWithoutChange);
        Assert.All(rows, change => Assert.InRange(change.Year, export.Meta.StartYear, export.Meta.EndYear));
        Assert.Contains(export.Settlements, settlement => settlement.CraftSupplyChanges is null);

        string json = WorldExporter.ToJson(export);
        Assert.Equal(json, WorldExporter.ToJson(WorldExporter.FromJson(json)));
    }
}
