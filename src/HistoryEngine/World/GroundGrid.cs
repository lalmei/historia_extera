using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Terrain;

namespace HistoryEngine.World;

/// <summary>Which cells a search may use, and what each one costs it.</summary>
/// <remarks>
/// A layer is what the search has to remember about how it reached a cell, such as how long it has
/// been out of sight of land. A rule with nothing to remember has one layer.
/// </remarks>
internal interface IGroundRule
{
    int Layers { get; }

    /// <summary>The layer a step onto this cell leads to, or -1 when the step is not allowed.</summary>
    int Enter(int cell, int layer);

    /// <summary>Whether a way may go on from this cell, or only end there.</summary>
    bool LeadsOn(int cell);

    int Toll(int cell);
}

/// <summary>
/// The hydrology grid as a graph of cells: the least-cost search that roads and ways share, and the
/// line a found way makes on the map.
/// </summary>
/// <remarks>
/// Costs are integers and the frontier is keyed on <c>cost × states + state</c>, so the minimum is
/// unique and the result does not depend on the heap. See <see cref="Roadbed"/>.
/// </remarks>
internal sealed class GroundGrid
{
    // Eight neighbours in the same fixed order the terrain layer uses. The order is part of the
    // determinism contract everywhere it appears; here it is belt and braces, since the frontier's
    // key already makes every pop unique.
    private static readonly int[] OffsetX = { 1, 1, 0, -1, -1, -1, 0, 1 };
    private static readonly int[] OffsetZ = { 0, 1, 1, 1, 0, -1, -1, -1 };

    /// <summary>Chamfer steps: an orthogonal move is 3, a diagonal 4, as in the distance planes.</summary>
    private const int OrthogonalStep = 3;

    private const int DiagonalStep = 4;

    private readonly TerrainBounds _bounds;
    private readonly bool _eastWestPeriodic;

    public GroundGrid(int width, int height, int stride, TerrainBounds bounds, bool eastWestPeriodic)
    {
        Width = width;
        Height = height;
        Stride = stride;
        _bounds = bounds;
        _eastWestPeriodic = eastWestPeriodic;
    }

    public int Width { get; }

    public int Height { get; }

    public int Stride { get; }

    public int Count => Width * Height;

    /// <summary>The cheapest run of cells from source to target, both included, or null.</summary>
    public int[]? Search<TRule>(int source, int target, TRule rule)
        where TRule : struct, IGroundRule
    {
        if (source == target) return new[] { source };

        int[] previous = Spread(source, target, rule, out int reached);
        return reached < 0 ? null : Walk(previous, reached);
    }

    /// <summary>
    /// The cheapest way from the source to every cell, as each cell's predecessor. For a rule of
    /// one layer; read with <see cref="WayTo"/>.
    /// </summary>
    public int[] SearchAll<TRule>(int source, TRule rule)
        where TRule : struct, IGroundRule =>
        Spread(source, target: -1, rule, out _);

    /// <summary>The cells from a <see cref="SearchAll"/>'s source to this one, or null if unreached.</summary>
    public int[]? WayTo(int[] previous, int source, int cell) =>
        cell != source && previous[cell] < 0 ? null : Walk(previous, cell);

    private int[] Spread<TRule>(int source, int target, TRule rule, out int reached)
        where TRule : struct, IGroundRule
    {
        int n = Count;
        int states = n * rule.Layers;

        var cost = new int[states];
        var previous = new int[states];
        var settled = new bool[states];

        Array.Fill(cost, int.MaxValue);
        Array.Fill(previous, -1);

        cost[source] = 0;
        reached = -1;

        // Keyed on cost × states + state, so the frontier has a total order and the minimum is
        // unique. That is what makes the result independent of the heap's internal tie-breaking,
        // which is not part of any framework's contract.
        var frontier = new PriorityQueue<int, long>();
        frontier.Enqueue(source, source);

        while (frontier.TryDequeue(out int state, out _))
        {
            if (settled[state]) continue;
            settled[state] = true;

            int idx = state % n;
            int layer = state / n;

            if (idx == target)
            {
                reached = state;
                break;
            }

            if (idx != source && !rule.LeadsOn(idx)) continue;

            int i = idx % Width;
            int j = idx / Width;

            for (int d = 0; d < 8; d++)
            {
                if (!TryNeighbour(i, j, d, out int cell)) continue;

                int onto = rule.Enter(cell, layer);
                if (onto < 0) continue;

                int next = (onto * n) + cell;
                if (settled[next]) continue;

                int step = (OffsetX[d] != 0 && OffsetZ[d] != 0) ? DiagonalStep : OrthogonalStep;
                int relaxed = cost[state] + (step * (rule.Toll(idx) + rule.Toll(cell)));

                if (relaxed >= cost[next]) continue;

                cost[next] = relaxed;
                previous[next] = state;
                frontier.Enqueue(next, ((long)relaxed * states) + next);
            }
        }

        return previous;
    }

    private int[] Walk(int[] previous, int end)
    {
        var cells = new List<int>();
        for (int at = end; at >= 0; at = previous[at]) cells.Add(at % Count);
        cells.Reverse();
        return cells.ToArray();
    }

    /// <summary>
    /// The line a run of cells makes between two exact places, with a vertex wherever it turns.
    /// </summary>
    /// <remarks>
    /// The cells are a dense trail at one vertex per 64 units; the road is the shape of that trail.
    /// Keeping only the turns cuts a typical path from around thirty points to under ten, which is
    /// export bytes and viewer geometry saved for a line that draws identically. The first and last
    /// cells are dropped because the caller has the settlements' exact coordinates, which are truer
    /// than the grid cell containing them.
    /// </remarks>
    public List<RoadPoint> Trace(int fromX, int fromZ, int[] cells, int toX, int toZ)
    {
        var points = new List<RoadPoint> { new(fromX, fromZ) };

        for (int k = 1; k < cells.Length - 1; k++)
        {
            int previousStep = StepBetween(cells[k - 1], cells[k]);
            int nextStep = StepBetween(cells[k], cells[k + 1]);
            if (previousStep == nextStep) continue;

            int i = cells[k] % Width;
            int j = cells[k] / Width;
            points.Add(new RoadPoint(
                _bounds.MinX + (i * Stride), _bounds.MinZ + (j * Stride)));
        }

        points.Add(new RoadPoint(toX, toZ));
        return points;
    }

    /// <summary>Direction from one cell to the next, as a packed pair. Only equality is asked of it.</summary>
    private int StepBetween(int from, int to)
    {
        int di = ColumnsBetween(from, to);
        int dj = (to / Width) - (from / Width);

        return ((di + 1) * 3) + (dj + 1);
    }

    /// <summary>Columns from one cell to another, the short way round a periodic world.</summary>
    private int ColumnsBetween(int from, int to)
    {
        int di = (to % Width) - (from % Width);

        // A wrapped step reads as a jump the width of the world; normalise it back to one cell so
        // a road crossing the seam is not given a spurious corner there.
        if (_eastWestPeriodic && di > Width / 2) di -= Width;
        if (_eastWestPeriodic && di < -(Width / 2)) di += Width;

        return di;
    }

    /// <summary>How many steps apart two cells are when diagonals count as one.</summary>
    public int StepsBetween(int from, int to) =>
        Math.Max(Math.Abs(ColumnsBetween(from, to)), Math.Abs((to / Width) - (from / Width)));

    /// <summary>Length along the polyline, the short way round a periodic world.</summary>
    public double LengthOf(List<RoadPoint> points)
    {
        double length = 0.0;

        for (int i = 1; i < points.Count; i++)
        {
            length += _bounds.Distance(
                points[i - 1].X, points[i - 1].Z, points[i].X, points[i].Z, _eastWestPeriodic);
        }

        return length;
    }

    public bool TryNeighbour(int i, int j, int d, out int index) =>
        TryCell(i + OffsetX[d], j + OffsetZ[d], out index) && index != (j * Width) + i;

    /// <summary>The cell at a column and row, wrapped on a periodic world; false off the map.</summary>
    public bool TryCell(int i, int j, out int index)
    {
        index = -1;

        if (j < 0 || j >= Height) return false;

        if (_eastWestPeriodic)
        {
            i = WrapIndex(i, Width);
        }
        else if (i < 0 || i >= Width)
        {
            return false;
        }

        index = (j * Width) + i;
        return true;
    }

    public int IndexOfWorld(int x, int z)
    {
        int normalizedX = _eastWestPeriodic ? _bounds.WrapX(x) : x;
        int i = Math.Clamp(
            (normalizedX - _bounds.MinX + (Stride / 2)) / Stride, 0, Width - 1);
        int j = Math.Clamp((z - _bounds.MinZ + (Stride / 2)) / Stride, 0, Height - 1);

        return (j * Width) + i;
    }

    private static int WrapIndex(int i, int width)
    {
        int wrapped = i % width;
        return wrapped < 0 ? wrapped + width : wrapped;
    }
}
