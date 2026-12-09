using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.World;
using Xunit;
using Xunit.Abstractions;

namespace HistoryEngine.Tests;

/// <summary>
/// The tanner (#263): hides, running water and oak bark, at village tier — and the craft every
/// leather trade stands on (#253).
/// </summary>
public sealed class TannerTests
{
    private static readonly ulong[] Panel = { 2, 7, 11, 42, 99 };

    private readonly ITestOutputHelper _out;

    public TannerTests(ITestOutputHelper output) => _out = output;

    /// <summary>A village with hides, water and woods in reach keeps a tannery; take any one away and it does not.</summary>
    [Fact]
    public void ATannerWantsHidesWaterAndBark()
    {
        Crafts.Supply village = Open(SettlementTier.Village);

        Assert.True(Crafts.Weight(Craft.Tanner, village) > 0.0, "a village with all three keeps no tanner");

        // Bark carted from woods one route away is bark: it is the woods in reach that matter.
        Assert.True(Crafts.Weight(Craft.Tanner, village with { Timber = false, Fuel = Crafts.Fuel.Carried }) > 0.0);

        Assert.Equal(0.0, Crafts.Weight(Craft.Tanner, village with { Hides = false }));
        Assert.Equal(0.0, Crafts.Weight(Craft.Tanner, village with { WaterPower = false }));
        Assert.Equal(0.0, Crafts.Weight(Craft.Tanner, village with { Timber = false, Fuel = Crafts.Fuel.None }));
    }

    /// <summary>
    /// Every craft that requires leather falls with each of the tanner's inputs: no hides, no
    /// water or no bark, and none of them can be held.
    /// </summary>
    /// <remarks>
    /// The table is walked rather than named, so a leather craft joins this test by being given its
    /// row in <see cref="Crafts.Requires"/>. The bookbinder's row is #273's; the armourer was
    /// considered and left out, for the reason the decision log for #263 gives.
    /// </remarks>
    [Fact]
    public void EveryLeatherCraftFallsWithTheTanner()
    {
        Crafts.Supply all = Open(SettlementTier.City);
        var withoutLeather = new[]
        {
            all with { Hides = false },
            all with { WaterPower = false },
            all with { Timber = false, Fuel = Crafts.Fuel.None },
        };

        var leather = Crafts.All.Where(craft => Needs(craft, Craft.Tanner)).ToList();
        _out.WriteLine("crafts that require leather: " + (leather.Count == 0 ? "none" : string.Join(", ", leather.Select(Crafts.Label))));
        Assert.Contains(Craft.Bookbinder, leather);

        foreach (Crafts.Supply without in withoutLeather)
        {
            Assert.Equal(0.0, Crafts.Weight(Craft.Tanner, without));
            foreach (Craft craft in leather) Assert.Equal(0.0, Crafts.Weight(craft, without));
        }

        static bool Needs(Craft craft, Craft needed) =>
            Crafts.Requires(craft).Any(direct => direct == needed || Needs(direct, needed));
    }

    /// <summary>
    /// Across the panel, a settlement keeps tanners exactly where hides, water and bark meet; some
    /// are villages; the bark gate takes some places out; and tanners are bound.
    /// </summary>
    [Fact]
    public void TannersStandWhereHidesWaterAndBarkMeet()
    {
        int sites = 0, villages = 0, barkless = 0, tanners = 0, guildsmen = 0;

        foreach (ulong seed in Panel)
        {
            WorldState world = HistoryRun.Execute(TestWorlds.Standard(seed)).World;
            int seedSites = 0, seedVillages = 0, seedBarkless = 0, seedTanners = 0, seedGuildsmen = 0;
            long company = 0;

            foreach (Settlement settlement in world.Settlements)
            {
                if (!settlement.IsActive) continue;

                Crafts.Supply supply = Crafts.SupplyAt(world, settlement);
                bool supports = Crafts.Supports(world, settlement, Craft.Tanner);
                Assert.Equal(supply.Hides && supply.WaterPower && supply.TimberInReach, supports);

                if (supply.Hides && supply.WaterPower && !supply.TimberInReach) seedBarkless++;
                if (!supports) continue;

                seedSites++;
                if (settlement.Tier < SettlementTier.Town) seedVillages++;
                company += Crafts.Practitioners(world, settlement, Craft.Tanner);
            }

            foreach (HistoryEvent entry in world.Chronicle.Events)
            {
                if (entry.Kind != EventKind.CraftTaken) continue;
                seedGuildsmen++;
                if (world.Figures[entry.Subject].Craft == Craft.Tanner) seedTanners++;
            }

            _out.WriteLine(
                $"seed {seed,3}: tanneries {seedSites,3} ({seedVillages,3} villages), hides and water without bark "
                + $"{seedBarkless,2}, company {company,5}, tanners recorded {seedTanners,3} of {seedGuildsmen} bound "
                + $"({(double)seedTanners / Math.Max(1, seedGuildsmen):P1})");

            sites += seedSites;
            villages += seedVillages;
            barkless += seedBarkless;
            tanners += seedTanners;
            guildsmen += seedGuildsmen;
        }

        _out.WriteLine(
            $"panel: tanneries {sites} ({villages} villages), barkless {barkless}, tanners {tanners} of {guildsmen} "
            + $"({(double)tanners / guildsmen:P1})");

        Assert.True(sites > 0, "no settlement on the panel kept a tannery");
        Assert.True(villages > 0, "no village on the panel kept a tannery");
        Assert.True(tanners > 0, "the panel bound nobody to the tannery");
    }

    /// <summary>A place that could keep every trade, at the given tier.</summary>
    private static Crafts.Supply Open(SettlementTier tier) => new(
        Tier: tier,
        IsCapital: false,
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
        Shipwork: true);
}
