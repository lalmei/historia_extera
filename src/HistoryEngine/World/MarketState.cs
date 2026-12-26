using HistoryEngine.Core;

namespace HistoryEngine.World;

/// <summary>What everybody buys, and what a market's prices are kept for.</summary>
public enum Good
{
    Grain = 0,
    Metal = 1,
    Cloth = 2,
    Salt = 3,
    Timber = 4,
}

/// <summary>What <see cref="WorldFeatures.Markets"/> remembers.</summary>
public sealed class MarketState
{
    /// <summary>The market of every town that has or had one.</summary>
    public DetMap<EntityId, TownMarket> Towns { get; } = new();

    /// <summary>Prices, coin and purse of every realm that ever had a market town.</summary>
    public DetMap<EntityId, RealmMarket> Realms { get; } = new();
}

/// <summary>
/// The prices of one town: 1 is what a thing costs in an ordinary year at an ordinary market, in silver.
/// </summary>
public sealed class TownMarket
{
    public TownMarket(int since, double[] prices)
    {
        Since = since;
        Prices = prices;
    }

    public int Since { get; }

    /// <summary>By <see cref="Good"/>.</summary>
    public double[] Prices { get; }

    /// <summary>What was written down, one row of whole percents for every <see cref="Markets.TownStep"/> years.</summary>
    public List<PriceRow> Rows { get; } = new();

    /// <summary>Years it has had enough roads to live on trade.</summary>
    public int YearsBusy { get; set; }

    /// <summary>Years since the last cart, while it had been a busy place.</summary>
    public int YearsSilent { get; set; }

    public List<int> RuinedYears { get; } = new();
}

/// <summary>Prices in one year, by <see cref="Good"/>, in percent of the ordinary price.</summary>
public readonly record struct PriceRow(int Year, int Grain, int Metal, int Cloth, int Salt, int Timber);

/// <summary>A good that could hardly be had, from one year to another.</summary>
public sealed class Shortage
{
    public Shortage(Good good, int from)
    {
        Good = good;
        From = from;
    }

    public Good Good { get; }

    public int From { get; }

    public int? To { get; set; }
}

/// <summary>One thing a crown did to its coin.</summary>
/// <param name="Silver">The share of the silver the coin is meant to hold that it held afterwards.</param>
public readonly record struct CoinChange(int Year, double Silver, bool Reform, EntityId RulerId);

public sealed class RealmMarket
{
    public RealmMarket(int since) => Since = since;

    public int Since { get; }

    /// <summary>What the realm's towns paid, on the average of their people, in the realm's own coin.</summary>
    public List<PriceRow> Rows { get; } = new();

    public List<Shortage> Shortages { get; } = new();

    public int? LastDearYear { get; set; }

    /// <summary>The first year the realm struck coin, if it ever did.</summary>
    public int? CoinSince { get; set; }

    /// <summary>The silver in the coin, as a share of what it is meant to hold.</summary>
    public double Silver { get; set; } = 1.0;

    /// <summary>What a price in silver has to be multiplied by to be paid in this coin. Follows the silver, late.</summary>
    public double Level { get; set; } = 1.0;

    /// <summary>How readily others take the coin, in [0, 1].</summary>
    public double Trust { get; set; } = 1.0;

    /// <summary>How empty the crown's chest is, in [0, 1].</summary>
    public double Strain { get; set; }

    public List<CoinChange> Coin { get; } = new();
}
