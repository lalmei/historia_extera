using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Systems;
using HistoryEngine.World;
using Xunit;
using Xunit.Abstractions;

namespace HistoryEngine.Tests;

/// <summary>
/// The shipwright (#259), the third learned craft: sheltered water, timber within reach and the
/// knowing, all three or no yard; and a realm's yards are what lets its coasts carry trade.
/// </summary>
public sealed class ShipwrightTests
{
    private static readonly ulong[] Panel = { 2, 7, 11, 42, 99 };

    private readonly ITestOutputHelper _out;

    public ShipwrightTests(ITestOutputHelper output) => _out = output;

    /// <summary>Each gate on its own closes the yard, and timber carted in is still timber.</summary>
    [Fact]
    public void EveryGateIsAskedAndTimberMayComeByRoad()
    {
        Crafts.Supply open = Open();

        Assert.True(Crafts.Weight(Craft.Shipwright, open) > 0.0);

        Assert.Equal(0.0, Crafts.Weight(Craft.Shipwright, open with { Shipwork = false }));
        Assert.Equal(0.0, Crafts.Weight(Craft.Shipwright, open with { Shelter = false }));
        Assert.Equal(0.0, Crafts.Weight(Craft.Shipwright, open with { Timber = false, Fuel = Crafts.Fuel.None }));
        Assert.Equal(0.0, Crafts.Weight(Craft.Shipwright, open with { Tier = SettlementTier.Village }));

        // A harbour on bare ground with oak woods one road away: frames were floated to the slip.
        Assert.True(Crafts.Weight(Craft.Shipwright, open with { Timber = false, Fuel = Crafts.Fuel.Carried }) > 0.0);

        Assert.True(Crafts.IsLearned(Craft.Shipwright));
    }

    /// <summary>
    /// Across the panel, a harbour town with timber in reach but without the knowing keeps no
    /// shipwright, and there are such towns.
    /// </summary>
    [Fact]
    public void NoHarbourBuildsHullsOnItsGroundAlone()
    {
        int unlearned = 0, learned = 0;

        foreach (ulong seed in Panel)
        {
            WorldState world = HistoryRun.Execute(TestWorlds.Standard(seed)).World;

            foreach (Settlement town in world.Settlements)
            {
                if (!town.IsActive || !Crafts.GroundAllows(world, town, Craft.Shipwright)) continue;

                if (town.Holds(Craft.Shipwright))
                {
                    learned++;
                    continue;
                }

                Assert.False(
                    Crafts.Supports(world, town, Craft.Shipwright),
                    $"seed {seed}: {town.Name} keeps shipwrights without knowing the craft");
                Assert.Equal(0, Crafts.Practitioners(world, town, Craft.Shipwright));
                unlearned++;
            }
        }

        _out.WriteLine($"towns with the ground for a yard: {unlearned} without the craft, {learned} with it");

        Assert.True(unlearned > 0, "no town on the panel had the ground for a yard and lacked the craft");
        Assert.True(learned > 0, "no town on the panel built hulls");
    }

    /// <summary>
    /// A harbour city can come to the craft on its own, so the yards are not only where the first
    /// capitals stood; and such a root names nobody who brought it.
    /// </summary>
    /// <remarks>
    /// Seed 7 founds no capital on sheltered water with its own woods. Before cities could raise
    /// a yard it built no hull in a thousand years; its first yard now arises in 171.
    /// </remarks>
    [Fact]
    public void AHarbourCityMayComeToTheCraftOnItsOwn()
    {
        int arose = 0;

        foreach (ulong seed in Panel)
        {
            WorldState world = HistoryRun.Execute(TestWorlds.Standard(seed)).World;

            foreach (Settlement town in world.Settlements)
            {
                foreach (PracticeHolding holding in town.Practices)
                {
                    // The bookbinder arises too, in a scriptorium (#273); BookbinderTests reads those.
                    if (holding.Origin != PracticeOrigin.Arose || holding.Craft != Craft.Shipwright) continue;
                    arose++;
                    Assert.True(holding.CarrierId.IsNone);
                    Assert.True(holding.FromSettlementId.IsNone);
                    Assert.True(
                        world.Regions[town.RegionId].HarbourQuality > 0.35,
                        $"seed {seed}: {town.Name} raised a yard on no sheltered water");

                    HistoryEvent entry = Assert.Single(
                        world.Chronicle.Events,
                        e => e.Kind == EventKind.PracticeArrived && e.Subject == town.Id && e.Year == holding.Since);
                    string prose = Narration.Render(entry, world.NameOf);
                    _out.WriteLine($"seed {seed}, {holding.Since}: {prose}");
                    Assert.Contains("among its own boatwrights", prose);
                }
            }
        }

        Assert.True(arose > 0, "no harbour city on the panel came to the craft on its own");
    }

    /// <summary>
    /// When every yard in the world closes, the coasts lose their trade the very next year, and
    /// only the coasts do.
    /// </summary>
    /// <remarks>
    /// <para>The issue asks for the loss to show in route traffic within a stated number of years.
    /// The number is one: <see cref="TradeRouteSystem"/> reads the realms' yards at the start of
    /// every year, so a yard lost in one year carries nothing in the next.</para>
    ///
    /// <para>Ticked at two years that are not formation years, so no route is opened between
    /// the readings and every route is measured twice under the same world but for its hulls.</para>
    /// </remarks>
    [Fact]
    public void LosingTheYardsCostsTheCoastsTheirTrafficTheNextYear()
    {
        int fell = 0, held = 0;

        foreach (ulong seed in Panel)
        {
            WorldState world = HistoryRun.Execute(TestWorlds.Standard(seed)).World;
            if (!world.Settlements.Any(s => s.IsActive && Crafts.Supports(world, s, Craft.Shipwright))) continue;

            int year = world.EndYear + 1;
            while ((year - world.StartYear) % 5 == 0 || (year + 1 - world.StartYear) % 5 == 0) year++;

            var system = new TradeRouteSystem();
            system.Tick(world, Stamp.Opening(year));
            Dictionary<EntityId, double> before = world.ActiveTradeRoutes().ToDictionary(r => r.Id, r => r.Traffic);

            foreach (Settlement town in world.Settlements)
            {
                foreach (PracticeHolding holding in town.Practices)
                {
                    if (holding.Craft != Craft.Shipwright || !holding.IsHeld) continue;
                    holding.LostYear = year;
                    holding.Loss = PracticeLoss.Decline;
                }
            }

            system.Tick(world, Stamp.Opening(year + 1));

            foreach (TradeRoute route in world.TradeRoutes)
            {
                if (!before.TryGetValue(route.Id, out double was)) continue;

                Assert.True(
                    route.Traffic <= was + 1e-12,
                    $"seed {seed}: {route.Id} gained traffic when the yards closed ({was:F4} → {route.Traffic:F4})");

                if (route.Traffic < was - 1e-12) fell++;
                else held++;
            }
        }

        _out.WriteLine($"routes whose traffic fell with the yards: {fell}; unchanged: {held}");

        Assert.True(fell > 0, "closing every yard moved no route's traffic");
        Assert.True(held > 0, "closing the yards moved every route, inland ones too");
    }

    /// <summary>A harbour town with every input of the yard at hand and the knowing.</summary>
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
        Shipwork: true);
}
