using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Terrain;

namespace HistoryEngine.World;

/// <summary>
/// Finds the way travellers take between two towns, by land, river or sea.
/// </summary>
/// <remarks>
/// <para>Used only in a world with <see cref="WorldConfig.RealWays"/>. It searches the same grid as
/// <see cref="Roadbed"/>, with the same search, and like it samples nothing.</para>
///
/// <para><b>Every answer depends on the ground and the two places alone.</b> Nothing here has to be
/// saved with a run: a resumed world asks again and is told the same.</para>
/// </remarks>
public sealed class Wayfinder
{
    /// <summary>Open water a ship that follows the coast will still cross, in world units.</summary>
    public const int CoastalCrossing = 64;

    /// <summary>Open water a ship of the high sea will cross.</summary>
    public const int HighSeaCrossing = 320;

    /// <summary>
    /// What a kind of country adds to a cell, against 10 for flat dry ground.
    /// </summary>
    /// <remarks>
    /// Marsh, desert and cold ground are gone round when the detour is modest. A glacier costs more
    /// than the worst mountain, so it is crossed only when there is nothing else.
    /// </remarks>
    private static int CountryToll(Biome biome) => biome switch
    {
        Biome.Glacier => 40,
        Biome.Wetland => 14,
        Biome.Alpine => 6,
        Biome.TropicalForest => 6,
        Biome.Desert => 5,
        Biome.Tundra => 5,
        Biome.Taiga => 2,
        Biome.TemperateForest => 2,
        _ => 0,
    };

    /// <summary>The most a height above, or a valley below, the country around it is worth.</summary>
    private const int HeightToll = 20;

    private const int ValleyGain = 3;

    /// <summary>What the world's largest river adds to a ford, on top of what any river costs.</summary>
    private const int WideFordToll = 90;

    /// <summary>What a lake costs the people of a town that stands in it. Nobody else crosses one.</summary>
    private const int LakeToll = 60;

    /// <summary>A sea cell beside the land, and one out of its reach, for a ship following the coast.</summary>
    private const int InshoreToll = 10;

    private const int OffshoreToll = 14;

    /// <summary>What a land cell between a town and its water costs a voyage.</summary>
    private const int QuayToll = 30;

    /// <summary>How many cells inland a town may stand and still have a landing.</summary>
    private const int LandingReach = 3;

    private readonly Roadbed _roadbed;
    private readonly GroundGrid _grid;
    private readonly bool[] _sea;
    private readonly bool[] _lake;
    private readonly bool[] _inshore;
    private readonly bool[] _isRiver;
    private readonly int[] _country;

    // The last search over open country. Marches ask for one battlefield many times running.
    private int _countryFrom = -1;
    private int[]? _countryWays;

    private Wayfinder(
        Roadbed roadbed, bool[] sea, bool[] lake, bool[] inshore, bool[] isRiver, int[] country)
    {
        _roadbed = roadbed;
        _grid = roadbed.Grid;
        _sea = sea;
        _lake = lake;
        _inshore = inshore;
        _isRiver = isRiver;
        _country = country;
    }

    public static Wayfinder Build(TerrainAtlas atlas, Roadbed roadbed)
    {
        GroundGrid cells = roadbed.Grid;
        TerrainSample[] grid = atlas.SampleGrid(cells.Stride, out int w, out int h);
        Hydrology hydrology = atlas.Hydrology;

        var sea = new bool[grid.Length];
        var lake = new bool[grid.Length];
        var inshore = new bool[grid.Length];
        var isRiver = new bool[grid.Length];
        var country = new int[grid.Length];

        for (int idx = 0; idx < grid.Length; idx++)
        {
            Biome biome = BiomeClassifier.Classify(grid[idx]);
            sea[idx] = grid[idx].IsSubmerged;
            lake[idx] = !sea[idx] && biome == Biome.Lake;
            country[idx] = CountryToll(biome);
        }

        int[] rise = Rise(cells, grid, sea);

        for (int j = 0; j < h; j++)
        {
            for (int i = 0; i < w; i++)
            {
                int idx = (j * w) + i;
                isRiver[idx] = hydrology.RiverAtNode(i, j);

                if (sea[idx])
                {
                    for (int d = 0; d < 8 && !inshore[idx]; d++)
                    {
                        inshore[idx] = cells.TryNeighbour(i, j, d, out int beside) && !sea[beside];
                    }

                    continue;
                }

                country[idx] += rise[idx] > 0
                    ? rise[idx] * HeightToll / 100
                    : rise[idx] * ValleyGain / 100;

                if (isRiver[idx])
                {
                    double flow = hydrology.FlowAt(
                        atlas.Bounds.MinX + (i * cells.Stride), atlas.Bounds.MinZ + (j * cells.Stride));
                    country[idx] += (int)(DetMath.Clamp01(flow) * 100.0) * WideFordToll / 100;
                }
            }
        }

        return new Wayfinder(roadbed, sea, lake, inshore, isRiver, country);
    }

    /// <summary>
    /// How far each land cell stands above the country around it, in hundredths of what is a lot in
    /// this world. Negative in a valley.
    /// </summary>
    /// <remarks>
    /// Scaled by the world's own ninetieth percentile, because one world's mountains are another's
    /// hills. Rounded to an integer here, as ruggedness is in <see cref="Roadbed.Build"/>.
    /// </remarks>
    private static int[] Rise(GroundGrid cells, TerrainSample[] grid, bool[] sea)
    {
        const int Around = 2;

        var above = new double[grid.Length];
        var sizes = new List<double>();

        for (int idx = 0; idx < grid.Length; idx++)
        {
            if (sea[idx]) continue;

            double sum = 0.0;
            int count = 0;

            for (int dj = -Around; dj <= Around; dj++)
            {
                for (int di = -Around; di <= Around; di++)
                {
                    if (!cells.TryCell((idx % cells.Width) + di, (idx / cells.Width) + dj, out int near)) continue;
                    if (sea[near]) continue;

                    sum += grid[near].Height;
                    count++;
                }
            }

            above[idx] = grid[idx].Height - (sum / count);
            sizes.Add(Math.Abs(above[idx]));
        }

        sizes.Sort();
        double much = sizes.Count == 0 ? 0.0 : sizes[(sizes.Count - 1) * 9 / 10];

        var rise = new int[grid.Length];
        if (much <= 0.0) return rise;

        for (int idx = 0; idx < rise.Length; idx++)
        {
            rise[idx] = (int)(Math.Clamp(above[idx] / much, -1.0, 1.0) * 100.0);
        }

        return rise;
    }

    /// <summary>The way a route between two towns takes, or null when the ground offers none.</summary>
    /// <remarks>
    /// A coastal route is walked only when no water its ships would enter joins the two towns, and
    /// any other route takes to the sea only when water parts them.
    /// </remarks>
    /// <param name="highSea">Whether ships from either town cross open water.</param>
    public (RouteWayKind Kind, double Length)? Find(
        Settlement a, Settlement b, TradeRouteMode mode, bool highSea)
    {
        return mode == TradeRouteMode.Coastal
            ? AtSea(a, b, highSea) ?? OnLand(a, b, mode)
            : OnLand(a, b, mode) ?? AtSea(a, b, highSea);
    }

    private (RouteWayKind Kind, double Length)? AtSea(Settlement a, Settlement b, bool highSea)
    {
        (RouteWayKind Kind, double Length)? bySea =
            Measure(a, b, BySea(a, b, highSea: false), RouteWayKind.Coast);

        // The high sea only where it is crossed and saves something. Otherwise a ship that could
        // cross still has no reason to leave the coast.
        if (highSea
            && BySea(a, b, highSea: true) is { } cells
            && LongestCrossing(cells) > OpenCells(highSea: false)
            && Measure(a, b, cells, RouteWayKind.HighSea) is { } across
            && (bySea is not { } coast || across.Length < coast.Length))
        {
            bySea = across;
        }

        return bySea;
    }

    private (RouteWayKind Kind, double Length)? OnLand(Settlement a, Settlement b, TradeRouteMode mode)
    {
        int[]? cells = ByLand(a, b, mode);
        if (cells is null) return null;

        int onRiver = 0;
        foreach (int cell in cells)
        {
            if (_isRiver[cell]) onRiver++;
        }

        // Two towns on two rivers are a river route as well, and most of their way may be dry.
        bool byRiver = mode == TradeRouteMode.River && onRiver * 2 >= cells.Length;
        return Measure(a, b, cells, byRiver ? RouteWayKind.River : RouteWayKind.Land);
    }

    /// <summary>The cells of the way over land, or null. For tests and for <see cref="Find"/>.</summary>
    internal int[]? ByLand(Settlement a, Settlement b, TradeRouteMode mode)
    {
        int source = _grid.IndexOfWorld(a.X, a.Z);
        int target = _grid.IndexOfWorld(b.X, b.Z);
        return _grid.Search(source, target, new LandRule(this, source, target, mode));
    }

    /// <summary>The cells of the way by sea, or null.</summary>
    internal int[]? BySea(Settlement a, Settlement b, bool highSea)
    {
        int source = _grid.IndexOfWorld(a.X, a.Z);
        int target = _grid.IndexOfWorld(b.X, b.Z);

        int fromLanding = LandingFrom(source);
        int toLanding = LandingFrom(target);
        if (fromLanding < 0 || toLanding < 0) return null;

        return _grid.Search(
            source, target, new SeaRule(this, source, fromLanding, target, toLanding, highSea));
    }

    /// <summary>
    /// The length of the way over open country from one town to another, or null when water parts them.
    /// </summary>
    /// <remarks>
    /// Searched outward from <paramref name="to"/> and kept until another place is asked about, so
    /// a whole host marching on one field costs one search.
    /// </remarks>
    internal double? OverCountry(Settlement from, Settlement to)
    {
        int field = _grid.IndexOfWorld(to.X, to.Z);
        int home = _grid.IndexOfWorld(from.X, from.Z);

        if (_countryWays is null || _countryFrom != field)
        {
            _countryWays = _grid.SearchAll(field, new LandRule(this, field, target: -1, TradeRouteMode.Overland));
            _countryFrom = field;
        }

        int[]? cells = _grid.WayTo(_countryWays, field, home);
        return cells is null
            ? null
            : _grid.LengthOf(_grid.Trace(to.X, to.Z, cells, from.X, from.Z));
    }

    /// <summary>How many cells of open water in a row ships will cross.</summary>
    private int OpenCells(bool highSea) =>
        Math.Max(1, (highSea ? HighSeaCrossing : CoastalCrossing) / _grid.Stride);

    /// <summary>The most cells of open water in a row on a way by sea.</summary>
    internal int LongestCrossing(int[] cells)
    {
        int longest = 0;
        int open = 0;

        foreach (int cell in cells)
        {
            open = _sea[cell] && !_inshore[cell] ? open + 1 : 0;
            longest = Math.Max(longest, open);
        }

        return longest;
    }

    /// <summary>Steps from a town's cell to the nearest sea, or -1 when it is too far for a landing.</summary>
    private int LandingFrom(int cell)
    {
        for (int reach = 0; reach <= LandingReach; reach++)
        {
            for (int dj = -reach; dj <= reach; dj++)
            {
                for (int di = -reach; di <= reach; di++)
                {
                    if (_grid.TryCell((cell % _grid.Width) + di, (cell / _grid.Width) + dj, out int near)
                        && _sea[near])
                    {
                        return reach;
                    }
                }
            }
        }

        return -1;
    }

    private (RouteWayKind Kind, double Length)? Measure(
        Settlement a, Settlement b, int[]? cells, RouteWayKind kind) =>
        cells is null ? null : (kind, _grid.LengthOf(_grid.Trace(a.X, a.Z, cells, b.X, b.Z)));

    internal bool IsSea(int cell) => _sea[cell];

    internal bool IsLake(int cell) => _lake[cell];

    /// <summary>
    /// Over dry land. Sea only where the way starts or ends, and a lake only when a town stands in it.
    /// </summary>
    private readonly struct LandRule : IGroundRule
    {
        private readonly Wayfinder _ways;
        private readonly int _target;
        private readonly TradeRouteMode _mode;
        private readonly bool _overLakes;

        /// <param name="target">The town the way goes to, or -1 to find the way to every cell.</param>
        public LandRule(Wayfinder ways, int source, int target, TradeRouteMode mode)
        {
            _ways = ways;
            _target = target;
            _mode = mode == TradeRouteMode.River ? TradeRouteMode.River : TradeRouteMode.Overland;
            _overLakes = ways._lake[source] || (target >= 0 && ways._lake[target]);
        }

        public int Layers => 1;

        public int Enter(int cell, int layer) =>
            _target < 0 || cell == _target || LeadsOn(cell) ? 0 : -1;

        public bool LeadsOn(int cell) => !_ways._sea[cell] && (_overLakes || !_ways._lake[cell]);

        public int Toll(int cell)
        {
            int toll = _ways._roadbed.Toll(cell, _mode, RoadGrade.Track);

            if (_ways._lake[cell]) return LakeToll;

            // On its river a boat is not concerned with the country beside it.
            return _mode == TradeRouteMode.River && _ways._isRiver[cell]
                ? toll
                : toll + _ways._country[cell];
        }
    }

    /// <summary>Over water, never further across the open than its ships dare.</summary>
    /// <remarks>
    /// The layer counts the open cells since the ship last had land beside it. That makes the limit
    /// a limit on each crossing, however long the whole voyage is.
    /// </remarks>
    private readonly struct SeaRule : IGroundRule
    {
        private readonly Wayfinder _ways;
        private readonly int _source;
        private readonly int _fromLanding;
        private readonly int _target;
        private readonly int _toLanding;
        private readonly int _open;
        private readonly bool _highSea;

        public SeaRule(
            Wayfinder ways, int source, int fromLanding, int target, int toLanding, bool highSea)
        {
            _ways = ways;
            _source = source;
            _fromLanding = fromLanding;
            _target = target;
            _toLanding = toLanding;
            _highSea = highSea;
            _open = ways.OpenCells(highSea);
        }

        public int Layers => _open + 1;

        public int Enter(int cell, int layer)
        {
            if (_ways._sea[cell])
            {
                if (_ways._inshore[cell]) return 0;
                return layer < _open ? layer + 1 : -1;
            }

            // The ground between a town and its landing, and no other.
            return cell == _source || cell == _target
                || _ways._grid.StepsBetween(cell, _source) < _fromLanding
                || _ways._grid.StepsBetween(cell, _target) < _toLanding
                    ? 0
                    : -1;
        }

        public bool LeadsOn(int cell) => true;

        public int Toll(int cell) =>
            !_ways._sea[cell] ? QuayToll
            : _highSea || _ways._inshore[cell] ? InshoreToll
            : OffshoreToll;
    }
}

/// <summary>Keeps each trade route's way up to date with what its ships can do.</summary>
public static class RouteWays
{
    /// <summary>
    /// How long a town must have built ships before its captains leave the coast behind.
    /// </summary>
    /// <remarks>
    /// A yard first builds coasters, and a crossing out of sight of land becomes ordinary trade only
    /// with the sailors who grew up beside it.
    /// </remarks>
    public const int YearsToHighSea = 40;

    /// <summary>Records the way a route takes this year, when it is not the one already recorded.</summary>
    /// <remarks>
    /// Searches when the route is founded and when its ships gain or lose the high sea, never
    /// otherwise. A route left with no way at all keeps its last one, which is still the shortest
    /// anybody knows.
    /// </remarks>
    public static void Keep(WorldState world, TradeRoute route, int year)
    {
        if (!world.Config.RealWays) return;

        Settlement a = world.Settlements[route.SettlementAId];
        Settlement b = world.Settlements[route.SettlementBId];

        bool highSea = KnowsHighSea(a, year) || KnowsHighSea(b, year);
        if (route.WaySurveyed && route.OnHighSea == highSea) return;

        route.WaySurveyed = true;
        route.OnHighSea = highSea;

        if (world.Wayfinder.Find(a, b, route.Mode, highSea) is not { } found) return;
        if (route.WayAt(year) is { } way && way.Kind == found.Kind && way.Length == found.Length) return;

        route.Ways.Add(new RouteWay(year, found.Kind, found.Length));
    }

    /// <summary>Whether a town has kept shipwrights long enough for its ships to cross open water.</summary>
    internal static bool KnowsHighSea(Settlement town, int year)
    {
        foreach (PracticeHolding holding in town.Practices)
        {
            if (holding.Craft == Craft.Shipwright
                && holding.IsHeld
                && year - holding.Since >= YearsToHighSea)
            {
                return true;
            }
        }

        return false;
    }
}
