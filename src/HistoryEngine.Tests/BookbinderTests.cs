using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Serialization;
using HistoryEngine.World;
using Xunit;
using Xunit.Abstractions;

namespace HistoryEngine.Tests;

/// <summary>The five panel worlds, run once for the class.</summary>
public sealed class BinderWorlds
{
    public BinderWorlds()
    {
        var runs = new HistoryRun[BookbinderTests.Panel.Length];
        Parallel.For(
            0,
            runs.Length,
            new ParallelOptions { MaxDegreeOfParallelism = 2 },
            i => runs[i] = HistoryRun.Execute(TestWorlds.Standard(BookbinderTests.Panel[i])));

        for (int i = 0; i < runs.Length; i++) Runs.Add(BookbinderTests.Panel[i], runs[i]);
    }

    public SortedDictionary<ulong, HistoryRun> Runs { get; } = new();
}

/// <summary>
/// The bookbinder (#273), the fourth learned craft: parchment off a tanner's frames, a temple or a
/// library to work for, and the knowing; a book is copied only where a binder can be reached; and
/// an illuminated copy is told apart from a plain one in the record.
/// </summary>
/// <remarks>
/// The panel worlds are shared by the class. The copying test runs further years of distribution
/// on them, which only adds copies; every other test here asks something that stays true of a
/// world with more copies in it, so the order the tests run in does not matter.
/// </remarks>
public sealed class BookbinderTests : IClassFixture<BinderWorlds>
{
    internal static readonly ulong[] Panel = { 2, 7, 11, 42, 99 };

    private readonly BinderWorlds _worlds;
    private readonly ITestOutputHelper _out;

    public BookbinderTests(BinderWorlds worlds, ITestOutputHelper output)
    {
        _worlds = worlds;
        _out = output;
    }

    /// <summary>
    /// Each gate on its own closes the bindery: the knowing, the house it works for, the market,
    /// and the tanner whose skins it binds in.
    /// </summary>
    [Fact]
    public void EveryGateIsAskedAndParchmentIsTheTannersWork()
    {
        Crafts.Supply open = Open();

        Assert.True(Crafts.Weight(Craft.Bookbinder, open) > 0.0);

        Assert.Equal(0.0, Crafts.Weight(Craft.Bookbinder, open with { Bookwork = false }));
        Assert.Equal(0.0, Crafts.Weight(Craft.Bookbinder, open with { Library = false }));
        Assert.Equal(0.0, Crafts.Weight(Craft.Bookbinder, open with { Wealth = false }));
        Assert.Equal(0.0, Crafts.Weight(Craft.Bookbinder, open with { Tier = SettlementTier.Village }));

        // The tanner's gate, whatever it is, is the binder's too: take away what the tanner
        // stands on and the binder falls with it.
        Assert.Contains(Craft.Tanner, Crafts.Requires(Craft.Bookbinder));
        Assert.Equal(0.0, Crafts.Weight(Craft.Bookbinder, open with { Hides = false }));
        Assert.Equal(0.0, Crafts.Weight(Craft.Bookbinder, open with { WaterPower = false }));

        Assert.True(Crafts.IsLearned(Craft.Bookbinder));
    }

    /// <summary>
    /// Across the panel, a town with the binder's ground but not the knowing keeps no binder, every
    /// town that keeps one has a temple, a monastery or books of its own, and there are both kinds.
    /// </summary>
    [Fact]
    public void BindersWorkOnlyWhereTheCraftIsHeldAndForAHouseOrALibrary()
    {
        int unlearned = 0, learned = 0;

        foreach ((ulong seed, HistoryRun run) in _worlds.Runs)
        {
            WorldState world = run.World;

            foreach (Settlement town in world.Settlements)
            {
                if (!town.IsActive) continue;

                if (Crafts.Supports(world, town, Craft.Bookbinder))
                {
                    Assert.True(town.Holds(Craft.Bookbinder));
                    Assert.True(
                        Crafts.KeepsBooksOrWorship(world, town),
                        $"seed {seed}: {town.Name} keeps binders with no temple, monastery or books");
                    Assert.True(Crafts.Supports(world, town, Craft.Tanner));
                    learned++;
                    continue;
                }

                if (!Crafts.GroundAllows(world, town, Craft.Bookbinder)) continue;

                Assert.False(town.Holds(Craft.Bookbinder));
                Assert.Equal(0, Crafts.Practitioners(world, town, Craft.Bookbinder));
                unlearned++;
            }
        }

        _out.WriteLine($"towns with the binder's ground: {unlearned} without the craft, {learned} with it");

        Assert.True(unlearned > 0, "no town on the panel had the binder's ground and lacked the craft");
        Assert.True(learned > 0, "no town on the panel kept binders");
    }

    /// <summary>
    /// A town with no binder within one road copies nothing, year after year, while towns that can
    /// reach one go on copying.
    /// </summary>
    /// <remarks>
    /// <para>Run on from the end of each panel world for <see cref="ExtraYears"/> years of
    /// distribution alone, so that nothing but copying changes and every year's copies can be laid
    /// against the binders of that year. A town is "cut off" for a year when neither it nor any
    /// town one live route away holds the craft at all: nothing distribution does can give it one,
    /// so it is cut off for the whole of that year whatever order the works are copied in.</para>
    ///
    /// <para>Every copy made must come from a town that reached a binder that year. Libraries only
    /// grow while distribution runs, so a town that reached a binder during the year still reaches
    /// one after it, and the check is read after.</para>
    /// </remarks>
    [Fact]
    public void ATownWithNoBinderInReachCopiesNothing()
    {
        int copies = 0, cutOffYears = 0, cutOffTowns = 0;

        foreach ((ulong seed, HistoryRun run) in _worlds.Runs)
        {
            WorldState world = run.World;
            var everCutOff = new SortedSet<EntityId>();

            for (int year = world.EndYear + 1; year <= world.EndYear + ExtraYears; year++)
            {
                var cutOff = new SortedSet<EntityId>();
                foreach (Settlement town in world.Settlements)
                {
                    if (!town.IsActive || !HoldsAnExemplar(world, town) || BindingNearby(world, town)) continue;
                    cutOff.Add(town.Id);
                }

                cutOffYears += cutOff.Count;
                everCutOff.UnionWith(cutOff);

                var before = Snapshot(world);
                Tomes.Distribute(world, year);

                foreach (Artifact artifact in world.Artifacts)
                {
                    if (artifact.TomeContents is not TomeContents contents) continue;

                    for (int i = before.TryGetValue(artifact.Id, out int had) ? had : 0; i < contents.Copies.Count; i++)
                    {
                        TomeCopy copy = contents.Copies[i];
                        Settlement source = world.Settlements[copy.SourceSettlementId];

                        Assert.DoesNotContain(copy.SourceSettlementId, cutOff);
                        Assert.True(
                            Tomes.BinderFor(world, source) is not null,
                            $"seed {seed}: {artifact.Name} was copied from {source.Name} in {year} with no binder in reach");
                        copies++;
                    }
                }
            }

            cutOffTowns += everCutOff.Count;
        }

        _out.WriteLine($"copies made in {ExtraYears} further years: {copies}; "
                       + $"towns holding books with no binder in reach: {cutOffTowns} ({cutOffYears} town-years, none copied)");

        Assert.True(copies > 0, "no town on the panel copied anything");
        Assert.True(cutOffTowns > 0, "every town holding a book on the panel could reach a binder");
    }

    /// <summary>
    /// Some copies are illuminated and most are plain, and the chronicle and the export each say
    /// which a copy is.
    /// </summary>
    [Fact]
    public void AnIlluminatedCopyIsToldApartFromAPlainOne()
    {
        int illuminated = 0, plain = 0;

        foreach ((ulong seed, HistoryRun run) in _worlds.Runs)
        {
            WorldState world = run.World;
            var exported = new Dictionary<(EntityId, EntityId), ExportTomeCopy>();
            foreach (ExportArtifact work in run.ToExport().Artifacts)
            {
                if (work.TomeContents is not ExportTomeContents contents) continue;
                foreach (ExportTomeCopy copy in contents.Copies) exported[(work.Id, copy.SettlementId)] = copy;
            }

            foreach (Artifact artifact in world.Artifacts)
            {
                if (artifact.TomeContents is not TomeContents contents) continue;

                foreach (TomeCopy copy in contents.Copies)
                {
                    HistoryEvent made = Assert.Single(
                        world.Chronicle.Events,
                        e => e.Kind == EventKind.ArtifactCopied
                             && e.Subject == artifact.Id
                             && e.Location == copy.SettlementId);

                    string? manner = null;
                    bool says = made.Data is not null && made.Data.TryGetValue("manner", out manner);
                    ExportTomeCopy written = exported[(artifact.Id, copy.SettlementId)];

                    if (copy.Illuminated)
                    {
                        Assert.True(says && manner == Tomes.IlluminatedManner, $"seed {seed}: an illuminated copy reads as plain");
                        Assert.True(written.Illuminated);
                        Assert.Contains("illuminated", Narration.Render(made, id => id.ToString()), StringComparison.Ordinal);
                        illuminated++;
                    }
                    else
                    {
                        Assert.False(says, $"seed {seed}: a plain copy reads as illuminated");
                        Assert.Null(written.Illuminated);
                        plain++;
                    }
                }
            }
        }

        _out.WriteLine($"copies: {illuminated} illuminated, {plain} plain");

        Assert.True(illuminated > 0, "no copy on the panel was illuminated");
        Assert.True(plain > illuminated, "illuminated copies were not the exception");
    }

    /// <summary>
    /// A binding that arose on its own did so beside a monastery, on the binder's ground, and the
    /// chronicle says it was found in the town's own scriptorium.
    /// </summary>
    /// <remarks>
    /// Arising is rare — a one-in-a-hundred yearly chance in a town that has a scriptorium and no
    /// binder yet, and most such towns are reached by a carried binder first — so the panel can
    /// hold none by the luck of the history. Once the crafts of #257–#274 met, it held none: seeds
    /// 37, 53 and 123 arise, and the five panel seeds do not. Further worlds are asked before the
    /// rule is called paper, as the craft census does; a rule that never fires finds none there
    /// either.
    /// </remarks>
    [Fact]
    public void BindingArisesOnlyInAScriptorium()
    {
        int arose = 0;

        foreach ((ulong seed, HistoryRun run) in _worlds.Runs) arose += CheckArisings(seed, run.World);

        foreach (ulong seed in Enumerable.Range(100, 40).Select(i => (ulong)i))
        {
            if (arose > 0) break;
            arose += CheckArisings(seed, HistoryRun.Execute(TestWorlds.Standard(seed)).World);
        }

        Assert.True(arose > 0, "no town on the panel or the forty worlds after it came to binding in its own scriptorium");
    }

    private int CheckArisings(ulong seed, WorldState world)
    {
        int arose = 0;

        foreach (Settlement town in world.Settlements)
        {
            foreach (PracticeHolding holding in town.Practices)
            {
                if (holding.Origin != PracticeOrigin.Arose || holding.Craft != Craft.Bookbinder) continue;
                arose++;

                Assert.True(holding.CarrierId.IsNone);
                Assert.True(holding.FromSettlementId.IsNone);
                Assert.True(Tomes.HasScriptorium(world, town), $"seed {seed}: {town.Name} found binding with no monastery");

                HistoryEvent entry = Assert.Single(
                    world.Chronicle.Events,
                    e => e.Kind == EventKind.PracticeArrived && e.Subject == town.Id && e.Year == holding.Since
                         && e.Data is not null && e.Data.TryGetValue("craft", out string? craft) && craft == "bookbinder");
                string prose = Narration.Render(entry, world.NameOf);
                _out.WriteLine($"seed {seed}, {holding.Since}: {prose}");
                Assert.Contains("in its own scriptorium", prose, StringComparison.Ordinal);
            }
        }

        return arose;
    }

    private const int ExtraYears = 40;

    private static Dictionary<EntityId, int> Snapshot(WorldState world)
    {
        var counts = new Dictionary<EntityId, int>();
        foreach (Artifact artifact in world.Artifacts)
        {
            if (artifact.TomeContents is TomeContents contents) counts[artifact.Id] = contents.Copies.Count;
        }

        return counts;
    }

    /// <summary>Whether a scribe could find a work to copy in this town: an original or a surviving copy.</summary>
    private static bool HoldsAnExemplar(WorldState world, Settlement town)
    {
        foreach (Artifact artifact in world.Artifacts)
        {
            if (artifact.TomeContents is not TomeContents contents) continue;
            if (artifact.IsExtant && artifact.HolderId == town.Id) return true;
            if (contents.Copies.Any(copy => copy.IsExtant && copy.SettlementId == town.Id)) return true;
        }

        return false;
    }

    /// <summary>Whether this town or any town one live route away holds the binder's craft at all.</summary>
    private static bool BindingNearby(WorldState world, Settlement town)
    {
        if (town.Holds(Craft.Bookbinder)) return true;

        foreach (TradeRoute route in TradeRoutes.From(world, town.Id))
        {
            EntityId other = route.Other(town.Id);
            if (world.Settlements.Contains(other) && world.Settlements[other].Holds(Craft.Bookbinder)) return true;
        }

        return false;
    }

    /// <summary>A town with every input of the bindery at hand and the knowing.</summary>
    private static Crafts.Supply Open() => new(
        Tier: SettlementTier.City,
        IsCapital: true,
        Ore: true,
        Fuel: Crafts.Fuel.Local,
        Stone: true,
        Timber: true,
        Wool: true,
        Hides: true,
        Grain: true,
        Clay: true,
        WaterPower: true,
        Shelter: true,
        Seagoing: true,
        SaltGround: true,
        Wealth: true,
        Connected: true,
        Goldwork: true,
        Sand: true,
        Glasswork: true,
        Shipwork: true,
        Bookwork: true,
        Library: true);
}
