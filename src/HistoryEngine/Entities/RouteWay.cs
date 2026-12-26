namespace HistoryEngine.Entities;

/// <summary>What a trade route's way runs over.</summary>
public enum RouteWayKind
{
    Land = 0,

    /// <summary>Along a river for at least half of the way. Only a river route has one.</summary>
    River = 1,

    /// <summary>By sea, in sight of land but for short crossings.</summary>
    Coast = 2,

    /// <summary>By sea, across open water a ship that hugs the shore would not enter.</summary>
    HighSea = 3,
}

/// <summary>
/// The way the traffic of a route takes from one year on, when the world has real ways.
/// </summary>
/// <remarks>
/// Only its length is kept. Unlike a <see cref="Road"/> nobody made it: it is what travellers
/// follow, so a route has one from its first year and nothing in the chronicle says so.
/// </remarks>
public sealed class RouteWay
{
    public RouteWay(int since, RouteWayKind kind, double length)
    {
        Since = since;
        Kind = kind;
        Length = length;
    }

    /// <summary>The first year the way was taken. It lasts until the next one in the list.</summary>
    public int Since { get; }

    public RouteWayKind Kind { get; }

    /// <summary>Length from town to town, in world units.</summary>
    public double Length { get; }

    /// <summary>The transport whose pace is kept on it.</summary>
    /// <remarks>
    /// Not always the route's own: see <see cref="TradeRoute.IsAtSea"/>.
    /// </remarks>
    public TradeRouteMode Mode => Kind switch
    {
        RouteWayKind.Land => TradeRouteMode.Overland,
        RouteWayKind.River => TradeRouteMode.River,
        _ => TradeRouteMode.Coastal,
    };
}
