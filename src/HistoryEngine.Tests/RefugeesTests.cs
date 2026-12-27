using System.Globalization;
using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Serialization;
using HistoryEngine.World;
using Xunit;

namespace HistoryEngine.Tests;

/// <summary>Where the people of a dead town go, with the feature that lets them choose (#426).</summary>
public sealed class RefugeesTests
{
    private static readonly Lazy<HistoryRun[]> Runs = new(() => new ulong[] { 11, 42 }
        .Select(seed => HistoryRun.Execute(TestWorlds.Standard(seed) with { Years = 600, Features = WorldFeatures.Refugees }))
        .ToArray());

    private static IEnumerable<(WorldState World, Exodus Exodus)> All() =>
        Runs.Value.SelectMany(run => run.World.Features.Refugees!.Exoduses.Select(exodus => (run.World, exodus)));

    [Fact]
    public void EveryAbandonedTownAccountsForEverybody()
    {
        foreach (HistoryRun run in Runs.Value)
        {
            WorldState world = run.World;
            RefugeeState state = world.Features.Refugees!;
            Assert.NotEmpty(state.Exoduses);
            Assert.Equal(
                world.Settlements.Where(town => !town.IsActive).Select(town => town.Id).OrderBy(id => id),
                state.Exoduses.Select(one => one.TownId).OrderBy(id => id));

            foreach (Exodus one in state.Exoduses)
            {
                Assert.Equal(one.People, one.Stayed + one.Crossed + one.Wild + one.Died);
                Assert.Equal(world.Settlements[one.TownId].Population, one.People);
                Assert.All(new[] { one.Stayed, one.Crossed, one.Wild, one.Died }, count => Assert.True(count >= 0));
                Assert.Equal(one.Stayed, one.Arrivals.Where(to => to.RealmId == one.RealmId).Sum(to => to.People));
                Assert.Equal(one.Crossed, one.Arrivals.Where(to => to.RealmId != one.RealmId).Sum(to => to.People));
                Assert.DoesNotContain(one.Arrivals, to => one.Refusals.Contains(to.RealmId));
            }
        }
    }

    [Fact]
    public void SomeLeaveTheirRealmThoughItWasNearAndTheChronicleSaysWhy()
    {
        var chosen = All().Where(item => item.Exodus.HadHome && item.Exodus.Crossed >= 10).ToList();
        Assert.NotEmpty(chosen);
        Assert.Contains(All(), item => item.Exodus.Refusals.Count > 0);

        foreach ((WorldState world, Exodus one) in chosen)
        {
            foreach (IGrouping<EntityId, Arrival> taken in one.Arrivals
                .Where(to => to.RealmId != one.RealmId)
                .GroupBy(to => to.RealmId)
                .Where(taken => taken.Sum(to => to.People) >= 10))
            {
                HistoryEvent line = Assert.Single(world.Chronicle.Events, entry =>
                    entry.Kind == EventKind.RefugeesCrossed && entry.Subject == one.TownId && entry.Object == taken.Key);
                Assert.Equal(one.Year, line.Year);
                Assert.Equal(taken.Sum(to => to.People).ToString(CultureInfo.InvariantCulture), line.DataValue("people"));
                Assert.DoesNotContain("near enough", line.DataValue("why"), StringComparison.Ordinal);
            }
        }
    }

    [Fact]
    public void AGroupInTheWildCanBeTracedToItsTown()
    {
        foreach (HistoryRun run in Runs.Value)
        {
            WorldState world = run.World;
            RefugeeState state = world.Features.Refugees!;
            Assert.NotEmpty(state.Groups);
            for (int i = 0; i < state.Groups.Count; i++)
            {
                WildGroup group = state.Groups[i];
                Assert.Equal(i, group.Number);
                Exodus from = Assert.Single(state.Exoduses, one => one.TownId == group.TownId);
                Assert.Equal((from.Wild, from.Year), (group.People, group.Year));
                Assert.True(world.Regions[group.RegionId].IsLand);
                Assert.Single(world.Chronicle.Events, entry =>
                    entry.Kind == EventKind.RefugeesInTheWild && entry.Subject == group.TownId && entry.Location == group.RegionId);
            }

            Assert.Equal(state.Exoduses.Sum(one => one.Wild), state.Groups.Sum(group => group.People));
            ExportRefugees export = run.ToExport().Features!.Refugees!;
            Assert.Equal(state.Exoduses.Count, export.Towns.Count);
            Assert.Equal(state.Groups.Count, export.Groups.Count);
        }
    }

    [Fact]
    public void NamedPeopleGoWhereTheirNeighboursWent()
    {
        int abroad = 0;
        foreach ((WorldState world, Exodus one) in All())
        {
            foreach (Figure figure in world.Figures)
            {
                Assert.False(figure.IsAlive && figure.ResidenceSettlementId == one.TownId, $"{figure.FullName} stayed in a ruin.");
                if (figure.Residences.Find(home => home.Reason == ResidenceReason.Flight && home.FromYear == one.Year) is not { } fled) continue;
                if (one.Arrivals.Exists(to => to.TownId == fled.SettlementId && to.RealmId != figure.CivilizationId)) abroad++;
            }
        }

        Assert.True(abroad > 0, "Nobody the chronicle follows went to another realm.");
    }

    [Fact]
    public void WithoutTheFeatureThereIsNothingOfIt()
    {
        WorldState world = HistoryRun.Execute(TestWorlds.Small()).World;
        Assert.Null(world.Features.Refugees);
        Assert.DoesNotContain(world.Chronicle.Events, entry => FeatureNames.Owner(entry.Kind) == WorldFeatures.Refugees);
    }
}
