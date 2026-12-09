using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Systems;
using HistoryEngine.Terrain;
using HistoryEngine.World;
using Xunit;
using Xunit.Abstractions;

namespace HistoryEngine.Tests;

/// <summary>
/// The apothecary (#274): a learned craft that is present at the deathbed and in the plague year,
/// changing nothing, and recorded anyway.
/// </summary>
/// <remarks>
/// The panel's worlds are run once for the class and shared, because every test here reads the
/// same five finished histories and the CPU is shared.
/// </remarks>
public sealed class ApothecaryTests
{
    private static readonly ulong[] Panel = { 2, 7, 11, 42, 99 };

    private static readonly Lazy<WorldState[]> Worlds = new(
        () => Panel.Select(seed => HistoryRun.Execute(TestWorlds.Standard(seed)).World).ToArray());

    private readonly ITestOutputHelper _out;

    public ApothecaryTests(ITestOutputHelper output) => _out = output;

    /// <summary>With a road, a market and a town, nobody keeps a shop who does not know the trade.</summary>
    [Fact]
    public void AMarketAloneNeverMakesAnApothecary()
    {
        Crafts.Supply open = Open();

        Assert.True(Crafts.IsLearned(Craft.Apothecary));
        Assert.True(Crafts.Weight(Craft.Apothecary, open) > 0.0);
        Assert.Equal(0.0, Crafts.Weight(Craft.Apothecary, open with { Physick = false }));

        // And the market is still asked of a town that knows how.
        Assert.Equal(0.0, Crafts.Weight(Craft.Apothecary, open with { Connected = false }));
        Assert.Equal(0.0, Crafts.Weight(Craft.Apothecary, open with { Wealth = false }));
        Assert.Equal(0.0, Crafts.Weight(Craft.Apothecary, open with { Tier = SettlementTier.Village }));
    }

    /// <summary>
    /// Across the panel, apothecaries are kept where the craft has reached and nowhere else, and
    /// both kinds of town exist.
    /// </summary>
    [Fact]
    public void ApothecariesAreKeptOnlyWhereTheCraftHasReached()
    {
        int unlearned = 0, learned = 0, keepers = 0;

        for (int i = 0; i < Panel.Length; i++)
        {
            WorldState world = Worlds.Value[i];

            foreach (Settlement town in world.Settlements)
            {
                if (!town.IsActive || !Crafts.GroundAllows(world, town, Craft.Apothecary)) continue;

                if (town.Holds(Craft.Apothecary))
                {
                    learned++;
                    if (Crafts.Practitioners(world, town, Craft.Apothecary) > 0) keepers++;
                    continue;
                }

                Assert.False(
                    Crafts.Supports(world, town, Craft.Apothecary),
                    $"seed {Panel[i]}: {town.Name} keeps apothecaries without knowing the trade");
                Assert.Equal(0, Crafts.Practitioners(world, town, Craft.Apothecary));
                unlearned++;
            }
        }

        _out.WriteLine($"towns with the market for it: {unlearned} without the trade, {learned} with it ({keepers} keeping a company)");

        Assert.True(unlearned > 0, "no town on the panel had the market for an apothecary and lacked the trade");
        Assert.True(keepers > 0, "no town on the panel kept apothecaries");
    }

    /// <summary>
    /// Every attendance stands beside the death or the plague arrival it records, in that year, in
    /// a town holding the trade, and names only a recorded apothecary free of their indenture.
    /// </summary>
    /// <remarks>
    /// Also the issue's measurement: how many notable deaths in bed and plague arrivals there were
    /// on the panel, and at how many of each the apothecaries are on the record.
    /// </remarks>
    [Fact]
    public void ApothecariesAreOnTheRecordAtDeathbedsAndInPlagueYearsWhereTheyAre()
    {
        int deathbeds = 0, attendedDeaths = 0, namedDeaths = 0;
        int arrivals = 0, attendedArrivals = 0, namedArrivals = 0;

        for (int i = 0; i < Panel.Length; i++)
        {
            WorldState world = Worlds.Value[i];
            ulong seed = Panel[i];

            var deaths = new HashSet<(EntityId, int)>();
            var reached = new HashSet<(EntityId, int, string)>();
            int seedDeathbeds = 0, seedAttended = 0, seedArrivals = 0, seedPlague = 0;

            foreach (HistoryEvent entry in world.Chronicle.Events)
            {
                switch (entry.Kind)
                {
                    case EventKind.FigureDied:
                        if (entry.Significance == Significance.Notable && IsDeathbed(world.Figures[entry.Subject]))
                        {
                            deaths.Add((entry.Subject, entry.Year));
                            seedDeathbeds++;
                        }

                        break;

                    case EventKind.PlagueBegan or EventKind.PlagueSpread:
                        reached.Add((entry.Subject, entry.Year, entry.Data!["name"]));
                        seedArrivals++;
                        break;

                    case EventKind.DeathbedAttended:
                        Assert.True(
                            deaths.Contains((entry.Subject, entry.Year)),
                            $"seed {seed}: an attendance on {world.NameOf(entry.Subject)} in {entry.Year} stands beside no notable death in bed");
                        AssertHeld(world, entry.Location, entry.Year, seed);
                        if (AssertApothecary(world, entry.Object, entry.Location, entry.Year, seed)) namedDeaths++;
                        seedAttended++;
                        break;

                    case EventKind.PlagueAttended:
                        Assert.True(
                            reached.Contains((entry.Subject, entry.Year, entry.Data!["name"])),
                            $"seed {seed}: apothecaries of {world.NameOf(entry.Subject)} named in {entry.Year} beside no plague arrival");
                        AssertHeld(world, entry.Subject, entry.Year, seed);
                        if (AssertApothecary(world, entry.Object, entry.Subject, entry.Year, seed)) namedArrivals++;
                        seedPlague++;
                        break;
                }
            }

            int figures = world.Figures.Count(f => f.Craft == Craft.Apothecary);
            int holding = world.Settlements.Count(s => s.IsActive && s.Holds(Craft.Apothecary));
            _out.WriteLine(
                $"seed {seed,3}: {holding,3} towns hold it at the end, {figures,3} recorded apothecaries; "
                + $"{seedAttended,3} of {seedDeathbeds,4} notable deaths in bed attended; "
                + $"{seedPlague,3} of {seedArrivals,3} plague arrivals attended");

            deathbeds += seedDeathbeds;
            attendedDeaths += seedAttended;
            arrivals += seedArrivals;
            attendedArrivals += seedPlague;
        }

        _out.WriteLine(
            $"panel: {attendedDeaths} of {deathbeds} notable deaths in bed attended ({namedDeaths} naming an apothecary), "
            + $"{attendedArrivals} of {arrivals} plague arrivals ({namedArrivals} naming one)");

        Assert.True(attendedDeaths > 0, "no deathbed on the panel was attended");
        Assert.True(attendedDeaths < deathbeds, "every deathbed on the panel was attended, so the gate asked nothing");
        Assert.True(attendedArrivals > 0, "no plague arrival on the panel was attended");
        Assert.True(attendedArrivals < arrivals, "every plague arrival was attended, so the gate asked nothing");
    }

    /// <summary>
    /// The attendance records change nothing about who dies: with them off, the same people die in
    /// the same years of the same causes, the same plagues kill the same numbers, and the towns end
    /// the same size.
    /// </summary>
    /// <remarks>
    /// The issue's explicit "no change to plague or mortality". Run against the shared panel worlds,
    /// each re-run with <see cref="WorldState.RecordsAttendance"/> off through the same front door
    /// <see cref="HistoryRun"/> uses.
    /// </remarks>
    [Fact]
    public void RecordingTheApothecariesChangesNoDeath()
    {
        int compared = 0, records = 0;

        for (int i = 0; i < Panel.Length; i++)
        {
            WorldState recorded = Worlds.Value[i];
            WorldState silent = RunSilent(TestWorlds.Standard(Panel[i]));
            ulong seed = Panel[i];

            Assert.Equal(recorded.Figures.Count, silent.Figures.Count);

            foreach (Figure figure in recorded.Figures)
            {
                Figure twin = silent.Figures[figure.Id];
                Assert.True(
                    figure.DeathYear == twin.DeathYear && figure.DeathCause == twin.DeathCause,
                    $"seed {seed}: {figure.FullName} died {figure.DeathYear} of {figure.DeathCause} with the records, "
                    + $"{twin.DeathYear} of {twin.DeathCause} without");
                if (figure.DeathYear is not null) compared++;
            }

            Assert.Equal(Tolls(recorded), Tolls(silent));
            Assert.Equal(
                recorded.Settlements.Select(s => s.Population).ToArray(),
                silent.Settlements.Select(s => s.Population).ToArray());

            int written = recorded.Chronicle.Events.Count(IsAttendance);
            Assert.Equal(0, silent.Chronicle.Events.Count(IsAttendance));
            records += written;
        }

        _out.WriteLine($"{compared} deaths identical with and without {records} attendance records");
        Assert.True(records > 0, "the panel wrote no attendance, so the comparison asked nothing");
    }

    private static bool IsAttendance(HistoryEvent entry) =>
        entry.Kind is EventKind.DeathbedAttended or EventKind.PlagueAttended;

    private static bool IsDeathbed(Figure figure) =>
        figure.DeathCause is DeathCause.OldAge or DeathCause.Illness;

    /// <summary>Every plague's name and recorded toll, in the order they ended.</summary>
    private static string[] Tolls(WorldState world) => world.Chronicle.Events
        .Where(e => e.Kind == EventKind.PlagueEnded)
        .Select(e => $"{e.Year} {e.Data!["name"]} {e.Data["dead"]} {e.Data["reached"]}")
        .ToArray();

    /// <summary>The same run <see cref="HistoryRun.Execute"/> makes, with the records off.</summary>
    private static WorldState RunSilent(WorldConfig config)
    {
        var sampler = new CountingTerrainSampler(new ProceduralTerrainSampler(
            config.Seed, config.Bounds, config.Terrain, config.EastWestPeriodic));

        WorldState world = WorldBuilder.Create(config, sampler);
        world.RecordsAttendance = false;
        new Simulator().Run(world);
        return world;
    }

    private static void AssertHeld(WorldState world, EntityId townId, int year, ulong seed)
    {
        Settlement town = world.Settlements[townId];
        bool held = town.Practices.Any(h =>
            h.Craft == Craft.Apothecary && h.Since <= year && (h.LostYear is null || h.LostYear >= year));

        Assert.True(held, $"seed {seed}: apothecaries attended in {town.Name} in {year}, which did not hold the trade");
    }

    /// <summary>Whether the attendance named somebody, asserting they were an apothecary of the town.</summary>
    private static bool AssertApothecary(WorldState world, EntityId named, EntityId townId, int year, ulong seed)
    {
        if (named.IsNone) return false;

        Figure apothecary = world.Figures[named];
        Assert.Equal(Craft.Apothecary, apothecary.Craft);
        Assert.True(
            apothecary.Grades.LastOrDefault(g => g.Year <= year)?.Grade >= CraftGrade.Journeyman,
            $"seed {seed}: {apothecary.FullName} attended in {world.NameOf(townId)} in {year} without being free of the trade");
        Assert.True(
            apothecary.DeathYear is null || apothecary.DeathYear >= year,
            $"seed {seed}: {apothecary.FullName} attended in {year}, after their own death");
        return true;
    }

    /// <summary>A town with every input of the apothecary's shop at hand and the knowing.</summary>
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
        Physick: true);
}
