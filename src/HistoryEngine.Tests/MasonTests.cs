using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Systems;
using HistoryEngine.World;
using Xunit;
using Xunit.Abstractions;

namespace HistoryEngine.Tests;

/// <summary>
/// The mason (#257): masons stand where there is stone, a built work names the masters who raised
/// it and travels for one when it must, and a garrison that cannot keep masons is the worse for it.
/// </summary>
public sealed class MasonTests
{
    private static readonly ulong[] Panel = { 2, 7, 11, 42, 99 };

    /// <summary>The panel, run once for every test in the class.</summary>
    private static readonly Lazy<(ulong Seed, WorldState World)[]> Worlds = new(() =>
        Panel.Select(seed => (seed, HistoryRun.Execute(TestWorlds.Standard(seed)).World)).ToArray());

    private readonly ITestOutputHelper _out;

    public MasonTests(ITestOutputHelper output) => _out = output;

    /// <summary>Every settlement on stone keeps masons, and none off it does.</summary>
    [Fact]
    public void MasonsExistWhereThereIsStone()
    {
        int on = 0, off = 0;
        foreach ((ulong seed, WorldState world) in Worlds.Value)
        {
            foreach (Settlement town in world.Settlements)
            {
                if (!town.IsActive) continue;

                bool stone = Crafts.SupplyAt(world, town).Stone;
                Assert.Equal(stone, Crafts.Supports(world, town, Craft.Mason));
                if (stone)
                {
                    Assert.True(Crafts.Practitioners(world, town, Craft.Mason) > 0, $"seed {seed}: {town.Name}");
                    on++;
                }
                else
                {
                    off++;
                }
            }
        }

        _out.WriteLine($"settlements on stone {on}, off it {off}");
        Assert.True(on > 0 && off > 0, "the panel never tests the stone gate both ways");
    }

    /// <summary>
    /// Every master named on a work is a master mason, named in the year the work went up at the
    /// town it stands in; a master called from elsewhere made the journey there that year, within
    /// a season's walk. Both kinds of naming occur.
    /// </summary>
    [Fact]
    public void ABuiltWorkNamesItsMastersAndTheyTravelToIt()
    {
        int named = 0, called = 0, works = 0, worksNamed = 0;
        var days = new List<int>();

        foreach ((ulong seed, WorldState world) in Worlds.Value)
        {
            var raised = new HashSet<(EntityId, int)>();
            foreach (HistoryEvent entry in world.Chronicle.Events)
            {
                if (entry.Kind != EventKind.WorkRaised) continue;

                Figure master = world.Figures[entry.Subject];
                Assert.Equal(Craft.Mason, master.Craft);
                Assert.True(master.Grade >= Grades.Top, $"seed {seed}: {master.Name} named on a work below mastery");
                Assert.True(HasWork(world, entry), $"seed {seed}: {master.Name} named on a work that was not raised");
                raised.Add((entry.Object, entry.Year));
                named++;

                if (entry.Extra is not { Count: > 0 } extra) continue;

                called++;
                Journey? journey = master.Journeys.FirstOrDefault(
                    j => j.Kind == JourneyKind.Works && j.Year == entry.Year && j.ToSettlementId == entry.Location
                         && j.FromSettlementId == extra[0]);
                Assert.True(journey is not null, $"seed {seed}: {master.Name} was called to a work and never went");
                int oneWay = Math.Max(1, journey!.DurationDays / 2);
                Assert.True(oneWay <= Masons.MaxWorksDays + 1, $"seed {seed}: a master walked {oneWay} days");
                days.Add(oneWay);
            }

            foreach (HistoryEvent entry in world.Chronicle.Events)
            {
                bool walls = entry.Kind == EventKind.SettlementFortified;
                bool house = entry.Kind == EventKind.HolySiteFounded
                             && Masons.IsBuiltWork(world.HolySites[entry.Subject]);
                if (!walls && !house) continue;

                works++;
                if (raised.Contains((entry.Subject, entry.Year))) worksNamed++;
            }
        }

        _out.WriteLine($"works {works}, {worksNamed} naming a master; masters named {named}, {called} of them called from elsewhere");
        if (days.Count > 0)
        {
            days.Sort();
            _out.WriteLine($"one-way days to the works: median {days[days.Count / 2]}, max {days[^1]}");
        }

        Assert.True(called > 0, "no master in the panel travelled to a work");
        Assert.True(named > called, "no work in the panel was raised by its own town's master");
        Assert.True(worksNamed < works, "every work named a master, so a work without one is never seen");
    }

    /// <summary>
    /// A garrison is short of a craft where it cannot keep masons (#253), and the shortfall costs
    /// it capacity it would otherwise have.
    /// </summary>
    /// <remarks>
    /// Asked of every settlement off stone, made a garrison for the question and put back: real
    /// garrisons are few enough that a panel may hold none on open ground. The other half is the
    /// panel's real garrisons, reported.
    /// </remarks>
    [Fact]
    public void AGarrisonWithoutMasonsIsWorseOff()
    {
        Assert.Contains(Craft.Mason, Specializations.RequiredCrafts(SettlementSpecialization.Military));

        int exercised = 0, garrisons = 0, garrisonsShort = 0;
        foreach ((ulong _, WorldState world) in Worlds.Value)
        {
            foreach (Settlement town in world.Settlements)
            {
                if (!town.IsActive) continue;

                if (town.Specialization == SettlementSpecialization.Military)
                {
                    garrisons++;
                    if (!Crafts.Supports(world, town, Craft.Mason)) garrisonsShort++;
                }

                if (Crafts.Supports(world, town, Craft.Mason)) continue;

                SettlementSpecialization kept = town.Specialization;
                town.Specialization = SettlementSpecialization.Military;
                try
                {
                    double shortfall = Crafts.Shortfall(world, town);
                    double withoutMasons = Crafts.Supports(world, town, Craft.Smith) ? 0.0 : 0.5;
                    Assert.Equal(withoutMasons + 0.5, shortfall, 9);
                    Assert.True(
                        Capacity(world, town, shortfall) < Capacity(world, town, shortfall - 0.5),
                        $"{town.Name}: lacking masons cost the garrison nothing");
                    exercised++;
                }
                finally
                {
                    town.Specialization = kept;
                }
            }
        }

        _out.WriteLine($"garrisons {garrisons}, {garrisonsShort} unable to keep masons; {exercised} off-stone settlements asked");
        Assert.True(exercised > 0, "no settlement in the panel stands off stone");
    }

    private static bool HasWork(WorldState world, HistoryEvent named)
    {
        foreach (HistoryEvent entry in world.Chronicle.Events)
        {
            if (entry.Year != named.Year || entry.Subject != named.Object) continue;
            if (entry.Kind is EventKind.SettlementFortified or EventKind.HolySiteFounded) return true;
        }

        return false;
    }

    private static double Capacity(WorldState world, Settlement settlement, double shortfall)
    {
        Civilization civilization = world.Civilizations[settlement.CivilizationId];
        return PopulationSystem.CapacityOf(
            world, civilization, world.CultureOf(civilization), settlement,
            world.Regions[settlement.RegionId], 0.5, 1.0, 1.0, shortfall);
    }
}
