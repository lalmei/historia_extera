using HistoryEngine.Core;
using HistoryEngine.Entities;

namespace HistoryEngine.World;

/// <summary>
/// What the prices of a world do to the rest of it.
/// </summary>
/// <remarks>
/// <see cref="Systems.MarketSystem"/> sets the prices; the other systems read them here, one year late, and
/// get the neutral answer in a world without <see cref="WorldFeatures.Markets"/>.
/// </remarks>
public static class Markets
{
    /// <summary>The number of <see cref="Good"/>s.</summary>
    public const int Goods = 5;

    /// <summary>Years between two rows of a town's prices.</summary>
    public const int TownStep = 5;

    /// <summary>The price of bread, against the ordinary one, from which people begin to murmur.</summary>
    private const double Murmur = 1.6;

    /// <summary>The most a bread price adds to the pressure on a town.</summary>
    private const double MostWant = 0.10;

    /// <summary>What a coin nobody trusts costs a route.</summary>
    private const double DistrustCost = 0.10;

    /// <summary>What a great difference in price between its two ends is worth to a route.</summary>
    private const double GapWorth = 0.10;

    /// <summary>For how long a ruined market keeps carts away.</summary>
    private const int RuinYears = 12;

    private const double RuinCost = 0.08;

    /// <summary>What dear bread adds to the unrest of a place.</summary>
    public static double Want(WorldState world, Settlement settlement)
    {
        if (world.Features.Markets is not { } state) return 0.0;
        if (!state.Towns.TryGetValue(settlement.Id, out TownMarket? market)) return 0.0;

        double level = state.Realms.TryGetValue(settlement.CivilizationId, out RealmMarket? realm) ? realm!.Level : 1.0;
        return MostWant * DetMath.InverseLerp(Murmur, 2.6, market!.Prices[(int)Good.Grain] * level);
    }

    /// <summary>What prices and coin do to the worth of a route: 1 when they do nothing.</summary>
    public static double Worth(WorldState world, Settlement a, Settlement b)
    {
        if (world.Features.Markets is not { } state) return 1.0;

        double worth = 1.0 - (DistrustCost * (1.0 - Math.Min(Trust(state, a.CivilizationId), Trust(state, b.CivilizationId))));
        if (state.Towns.TryGetValue(a.Id, out TownMarket? one) && state.Towns.TryGetValue(b.Id, out TownMarket? two))
        {
            double gap = 0.0;
            for (int good = 0; good < Goods; good++) gap = Math.Max(gap, Math.Abs(one!.Prices[good] - two!.Prices[good]));
            worth += GapWorth * DetMath.InverseLerp(0.15, 0.9, gap);
            if (Ruined(one!, world.Year) || Ruined(two!, world.Year)) worth -= RuinCost;
        }

        return worth;
    }

    /// <summary>How empty a crown's chest is, from 0 when nobody counts such things.</summary>
    public static double Emptiness(WorldState world, EntityId realm) =>
        world.Features.Markets is { } state && state.Realms.TryGetValue(realm, out RealmMarket? found) ? found!.Strain : 0.0;

    private static double Trust(MarketState state, EntityId realm) =>
        state.Realms.TryGetValue(realm, out RealmMarket? found) ? found!.Trust : 1.0;

    private static bool Ruined(TownMarket market, int year) =>
        market.RuinedYears.Count > 0 && year - market.RuinedYears[market.RuinedYears.Count - 1] < RuinYears;
}
