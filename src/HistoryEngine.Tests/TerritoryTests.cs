using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Serialization;
using HistoryEngine.World;
using Xunit;

namespace HistoryEngine.Tests;

/// <summary>
/// Covers the property the viewer's map depends on: <b>who held what, in any year, is
/// replayable from the event log alone</b>.
/// </summary>
/// <remarks>
/// The export ships each region's <i>final</i> owner and nothing else, so a map that shows the
/// world as it stood in year 140 has to rebuild ownership by replaying the chronicle. That only
/// works if every transfer of land is in the log — including the two that are easy to forget,
/// because neither goes through the expansion system: the homeland a realm claims at its
/// founding, and the provinces a realm releases when it ends.
///
/// <para>Asserted here rather than in the viewer because it is the engine's promise. A system
/// added in a later milestone that moves a border without recording it would leave the viewer
/// drawing a border that never existed, and the failure would surface as a map that looks
/// plausible — the worst kind.</para>
/// </remarks>
public sealed class TerritoryTests
{
    /// <summary>Three centuries, with the named options: one that moves a border has to record it too (#485).</summary>
    private static WorldConfig Centuries(ulong seed, string options) =>
        TestWorlds.Standard(seed) with { Features = FeatureNames.Parse(options) };

    [Theory]
    [InlineData(42UL, "")]
    [InlineData(7UL, "")]
    [InlineData(99UL, "")]
    [InlineData(42UL, "all")]
    [InlineData(7UL, "all")]
    [InlineData(99UL, "all")]
    public void EventLogReplaysToTheFinalMap(ulong seed, string options)
    {
        WorldExport export = HistoryRun.Execute(Centuries(seed, options)).ToExport();

        IReadOnlyDictionary<EntityId, EntityId> replayed = ReplayTo(export, export.Meta.EndYear);

        foreach (ExportRegion region in export.Regions)
        {
            EntityId? owner = replayed.TryGetValue(region.Id, out EntityId held) ? held : null;

            Assert.Equal(region.Owner, owner);
        }
    }

    /// <summary>The seat of every realm is in the log too, also when it was lost with its region.</summary>
    /// <remarks>
    /// A seat that falls to an enemy is replaced on the spot, and that replacement was silent for a long
    /// time: the viewer went on drawing the old capital, in a town that belonged to somebody else.
    /// </remarks>
    [Theory]
    [InlineData(42UL, "")]
    [InlineData(7UL, "")]
    [InlineData(99UL, "")]
    [InlineData(11UL, "")]
    [InlineData(42UL, "all")]
    [InlineData(7UL, "all")]
    [InlineData(99UL, "all")]
    [InlineData(11UL, "all")]
    public void EventLogReplaysToTheFinalCapitals(ulong seed, string options)
    {
        WorldState world = HistoryRun.Execute(Centuries(seed, options)).World;

        var seats = new Dictionary<EntityId, EntityId>();
        foreach (HistoryEvent entry in world.Chronicle.Events)
        {
            if (entry.Kind is EventKind.CivilizationFounded or EventKind.CapitalMoved)
            {
                seats[entry.Subject] = entry.Location;
            }
        }

        foreach (Civilization realm in world.Civilizations)
        {
            if (realm.IsActive) Assert.Equal(realm.CapitalId, seats[realm.Id]);
        }
    }

    /// <summary>
    /// Claims stay in the log — they are how ownership is replayed — but they are not history.
    /// </summary>
    [Fact]
    public void RegionClaimsAreRoutine()
    {
        WorldExport export = HistoryRun.Execute(TestWorlds.Standard()).ToExport();
        List<ExportEvent> claims = export.Events
            .Where(entry => entry.Kind == EventKind.RegionClaimed)
            .ToList();

        Assert.NotEmpty(claims);
        Assert.All(claims, entry => Assert.Equal(Significance.Routine, entry.Significance));
    }

    /// <summary>
    /// Every realm claims its homeland in the year it is founded.
    /// </summary>
    /// <remarks>
    /// Without this the replay starts each realm with no land at all and only catches up once it
    /// expands, which on a slow-growing realm is decades of a blank capital sitting in nobody's
    /// territory.
    /// </remarks>
    [Theory]
    [InlineData("")]
    [InlineData("all")]
    public void EveryRealmClaimsItsHomelandAtItsFounding(string options)
    {
        WorldExport export = HistoryRun.Execute(Centuries(42, options)).ToExport();

        foreach (ExportCivilization civilization in export.Civilizations)
        {
            IReadOnlyDictionary<EntityId, EntityId> atFounding =
                ReplayTo(export, civilization.FoundedYear);

            Assert.Contains(atFounding, entry => entry.Value == civilization.Id);
        }
    }

    /// <summary>
    /// A fallen realm holds nothing, in any year after it ended.
    /// </summary>
    /// <remarks>
    /// The case the release events exist for. A realm that ends releases its land in the same
    /// year, and a replay that missed those events would leave a dead realm's colour on the map
    /// for the rest of the run — including over regions a neighbour has since claimed for itself,
    /// which is how the omission would first be noticed.
    /// </remarks>
    /// <remarks>
    /// Over several standard seeds rather than one, because whether a particular seed contains
    /// a fallen realm at all is a property of the balance constants, not of the invariant being
    /// checked. Pinned to seed 42 at 300 years, this failed after deliberate simulation tuning —
    /// not because a dead realm held land, but because that seed no longer had a dead realm, and
    /// the precondition guarding the real assertion was the only thing that fired.
    /// </remarks>
    [Theory]
    [InlineData("")]
    [InlineData("all")]
    public void NoLandIsHeldByARealmThatHasEnded(string options)
    {
        int realmsChecked = 0;

        // Seed 18 joined when the shipwright (#259) left the panel with no fallen realm; see
        // WarTests.ARealmCanBeConqueredOutOfExistence for the rate.
        foreach (ulong seed in new ulong[] { 2, 7, 11, 42, 99, 18 })
        {
            WorldExport export = HistoryRun.Execute(Centuries(seed, options)).ToExport();

            var endedIn = new Dictionary<EntityId, int>();
            foreach (ExportCivilization civilization in export.Civilizations)
            {
                if (civilization.EndedYear is int ended) endedIn[civilization.Id] = ended;
            }

            realmsChecked += endedIn.Count;
            if (endedIn.Count == 0) continue;

            var owners = new Dictionary<EntityId, EntityId>();
            int year = export.Meta.StartYear;

            foreach (ExportEvent entry in export.Events)
            {
                // Checked on each year boundary rather than each event: within the year a realm
                // falls, the ending is written before the provinces it gives up, and that ordering
                // is deliberate.
                if (entry.Year != year)
                {
                    AssertNoDeadLandlords(owners, endedIn, year);
                    year = entry.Year;
                }

                Apply(owners, entry);
            }

            AssertNoDeadLandlords(owners, endedIn, year);
        }

        Assert.True(realmsChecked > 0, "No realm fell in any tested world, so nothing was checked.");
    }

    /// <summary>A realm that falls with land still in its hands gives it up in the log too.</summary>
    /// <remarks>
    /// Made to happen, because it hardly ever does: a realm has nearly always lost its last region before it falls, so
    /// the worlds above pass just as well when this release is never written (#485).
    /// </remarks>
    [Theory]
    [InlineData("")]
    [InlineData("all")]
    public void ARealmThatFallsWithItsLandGivesItUpInTheLog(string options)
    {
        HistoryRun run = HistoryRun.Execute(Centuries(42, options));
        WorldState world = run.World;
        Civilization realm = world.Civilizations.First(one => one.IsActive && one.TerritoryRegionIds.Count > 1);
        List<EntityId> held = realm.TerritoryRegionIds.Where(id => world.Regions[id].Owner == realm.Id).ToList();
        Assert.NotEmpty(held);

        Realms.Fall(world, realm, world.Config.StartYear + world.Config.Years - 1);

        IReadOnlyDictionary<EntityId, EntityId> replayed = ReplayTo(run.ToExport(), int.MaxValue);
        Assert.All(held, id => Assert.False(replayed.ContainsKey(id), $"{id} is still held by {realm.Name} in the log."));
    }

    private static void AssertNoDeadLandlords(
        Dictionary<EntityId, EntityId> owners,
        Dictionary<EntityId, int> endedIn,
        int year)
    {
        foreach ((EntityId regionId, EntityId ownerId) in owners)
        {
            if (endedIn.TryGetValue(ownerId, out int ended) && ended <= year)
            {
                Assert.Fail(
                    $"{regionId} was still held by {ownerId} in year {year}, " +
                    $"but that realm ended in {ended}.");
            }
        }
    }

    /// <summary>Ownership as it stood at the end of <paramref name="year"/>.</summary>
    private static IReadOnlyDictionary<EntityId, EntityId> ReplayTo(WorldExport export, int year)
    {
        var owners = new Dictionary<EntityId, EntityId>();

        foreach (ExportEvent entry in export.Events)
        {
            if (entry.Year > year) break;

            Apply(owners, entry);
        }

        return owners;
    }

    private static void Apply(Dictionary<EntityId, EntityId> owners, ExportEvent entry)
    {
        switch (entry.Kind)
        {
            case EventKind.RegionClaimed:
            case EventKind.RegionCeded:
                if (entry.Subject is EntityId claimed && entry.Object is EntityId claimant)
                {
                    owners[claimed] = claimant;
                }

                break;

            case EventKind.RegionReleased:
                if (entry.Subject is EntityId released) owners.Remove(released);

                break;
        }
    }
}
