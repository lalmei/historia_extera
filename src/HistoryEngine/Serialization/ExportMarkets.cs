using HistoryEngine.Core;
using HistoryEngine.World;

namespace HistoryEngine.Serialization;

/// <summary>Prices, shortages, and coin that loses its worth.</summary>
/// <param name="Goods">What the columns of every <c>prices</c> are, in order.</param>
public sealed record ExportMarkets(
    IReadOnlyList<Good> Goods,
    IReadOnlyList<ExportRealmMarket> Realms,
    IReadOnlyList<ExportTownMarket> Towns)
{
    internal static ExportMarkets? Of(WorldState world)
    {
        if (world.Features.Markets is not { } state) return null;

        var realms = new List<ExportRealmMarket>();
        foreach (KeyValuePair<EntityId, RealmMarket> entry in state.Realms)
        {
            RealmMarket market = entry.Value;
            realms.Add(new ExportRealmMarket(
                entry.Key,
                market.Rows.Count == 0 ? market.Since : market.Rows[0].Year,
                Columns(Yearly(market.Rows)),
                market.Shortages.Select(one => new ExportShortage(one.Good, one.From, one.To)).ToList(),
                market.CoinSince is not int since ? null : new ExportCoin(
                    since,
                    market.Silver,
                    market.Level,
                    market.Trust,
                    market.Coin.Select(change => new ExportCoinChange(
                        change.Year, change.Silver, change.Reform, change.RulerId.IsNone ? null : change.RulerId)).ToList())));
        }

        var towns = new List<ExportTownMarket>();
        foreach (KeyValuePair<EntityId, TownMarket> entry in state.Towns)
        {
            // A village with a road for a year or two has nothing to draw.
            TownMarket market = entry.Value;
            if (market.Rows.Count < 2 && market.RuinedYears.Count == 0) continue;
            towns.Add(new ExportTownMarket(
                entry.Key,
                market.Rows.Select(row => row.Year).ToList(),
                Columns(market.Rows),
                market.RuinedYears.Count == 0 ? null : market.RuinedYears));
        }

        return new ExportMarkets(Enum.GetValues<Good>(), realms, towns);
    }

    /// <summary>One row for every year, the last known one standing in for a year without a market.</summary>
    private static List<PriceRow> Yearly(List<PriceRow> rows)
    {
        var filled = new List<PriceRow>();
        foreach (PriceRow row in rows)
        {
            while (filled.Count > 0 && filled[^1].Year < row.Year - 1) filled.Add(filled[^1] with { Year = filled[^1].Year + 1 });
            filled.Add(row);
        }

        return filled;
    }

    private static IReadOnlyList<IReadOnlyList<int>> Columns(List<PriceRow> rows) => new IReadOnlyList<int>[]
    {
        rows.Select(row => row.Grain).ToList(),
        rows.Select(row => row.Metal).ToList(),
        rows.Select(row => row.Cloth).ToList(),
        rows.Select(row => row.Salt).ToList(),
        rows.Select(row => row.Timber).ToList(),
    };
}

/// <summary>What a realm's towns paid, on the average of their people, in the realm's own coin.</summary>
/// <param name="FromYear">The year of the first value of every column; the others follow year by year.</param>
/// <param name="Prices">One column for each good, in percent of the ordinary price.</param>
public sealed record ExportRealmMarket(
    EntityId RealmId,
    int FromYear,
    IReadOnlyList<IReadOnlyList<int>> Prices,
    IReadOnlyList<ExportShortage> Shortages,
    ExportCoin? Coin);

/// <summary>A good that could hardly be had. Still going on without a <paramref name="To"/>.</summary>
public sealed record ExportShortage(Good Good, int From, int? To);

/// <summary>A realm's coin as the last year left it, and what was done to it before.</summary>
/// <param name="Silver">The silver in it, as a share of what it is meant to hold.</param>
/// <param name="Level">What a price in silver is multiplied by to be paid in it.</param>
/// <param name="Trust">How readily others take it, in [0, 1].</param>
public sealed record ExportCoin(
    int Since, double Silver, double Level, double Trust, IReadOnlyList<ExportCoinChange> Changes);

public sealed record ExportCoinChange(int Year, double Silver, bool Reform, EntityId? RulerId);

/// <summary>The prices of one town in silver, every five years or so.</summary>
public sealed record ExportTownMarket(
    EntityId TownId,
    IReadOnlyList<int> Years,
    IReadOnlyList<IReadOnlyList<int>> Prices,
    IReadOnlyList<int>? Ruined);
