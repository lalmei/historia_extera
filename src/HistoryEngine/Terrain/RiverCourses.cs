using HistoryEngine.Core;

namespace HistoryEngine.Terrain;

/// <summary>
/// Lays a backend's own river lines over the hydrology grid.
/// </summary>
/// <remarks>
/// <para>The grid is kept, so everything that reads it reads a real river as it read a derived one:
/// the wettest few percent of the land, where the water goes next, and where two rivers meet. Only
/// the drawn pieces leave the grid and follow the true course.</para>
///
/// <para>An image of the flow was tried first and gave false meetings. A winding river touches cells
/// on both of its sides, and an image does not say which of them the water goes to.</para>
/// </remarks>
internal sealed class RiverCourses
{
    private RiverCourses(
        int[] downstream,
        double[] flow,
        bool[] isRiver,
        bool[] isConfluence,
        List<Hydrology.RiverSegment> segments)
    {
        Downstream = downstream;
        Flow = flow;
        IsRiver = isRiver;
        IsConfluence = isConfluence;
        Segments = segments;
    }

    /// <summary>The next cell along the widest river of each cell, or -1 where that river ends.</summary>
    public int[] Downstream { get; }

    /// <summary>The square of the greatest width in each cell, so it grows as the discharge does.</summary>
    public double[] Flow { get; }

    public bool[] IsRiver { get; }

    public bool[] IsConfluence { get; }

    public List<Hydrology.RiverSegment> Segments { get; }

    public static RiverCourses Lay(
        IReadOnlyList<RiverLine> source,
        bool[] submerged,
        int w,
        int h,
        int stride,
        TerrainBounds bounds,
        bool eastWestPeriodic,
        double riverFraction)
    {
        var grid = new Grid(w, h, stride, bounds, eastWestPeriodic);
        int n = w * h;

        List<Reach> reaches = Split(source, eastWestPeriodic);
        foreach (Reach reach in reaches) grid.Walk(reach);
        int[] next = Successors(reaches);

        var width = new double[n];
        var downstream = new int[n];
        Array.Fill(downstream, -1);

        // One reach at a time, on arrays that remember which reach wrote them last.
        var writer = new int[n];
        Array.Fill(writer, -1);
        var reachWidth = new double[n];
        var reachNext = new int[n];

        for (int r = 0; r < reaches.Count; r++)
        {
            List<int> cells = reaches[r].Cells;
            List<double> widths = reaches[r].Widths;

            // From the end, so a cell a bend comes back to sends its water where it goes at last.
            for (int k = cells.Count - 1; k >= 0; k--)
            {
                int cell = cells[k];
                if (writer[cell] != r)
                {
                    writer[cell] = r;
                    reachWidth[cell] = 0.0;
                    reachNext[cell] = k < cells.Count - 1 ? cells[k + 1] : Beyond(reaches, next, r, cell);
                }

                reachWidth[cell] = Math.Max(reachWidth[cell], widths[k]);
            }

            foreach (int cell in cells)
            {
                bool wider = reachWidth[cell] > width[cell];
                bool goesOn = reachWidth[cell] == width[cell] && downstream[cell] < 0;
                if (!wider && !goesOn) continue;

                width[cell] = reachWidth[cell];
                downstream[cell] = reachNext[cell];
            }
        }

        double cut = Cut(width, submerged, riverFraction);
        var isRiver = new bool[n];
        var flow = new double[n];
        double widest = 0.0;

        for (int i = 0; i < n; i++)
        {
            flow[i] = width[i] * width[i];
            isRiver[i] = !submerged[i] && width[i] >= cut;
            if (!submerged[i]) widest = Math.Max(widest, width[i]);
        }

        // The sea holds the last point of most rivers. It has no flow of its own.
        for (int i = 0; i < n; i++)
        {
            if (submerged[i]) flow[i] = 0.0;
        }

        return new RiverCourses(
            downstream,
            flow,
            isRiver,
            Meetings(reaches, grid, isRiver, cut),
            Pieces(reaches, grid, submerged, cut, widest));
    }

    /// <summary>The smallest width that counts as a river: that of the wettest land cells, and never none.</summary>
    private static double Cut(double[] width, bool[] submerged, double riverFraction)
    {
        var land = new List<double>();
        for (int i = 0; i < width.Length; i++)
        {
            if (!submerged[i]) land.Add(width[i]);
        }

        if (land.Count == 0) return 1.0;

        land.Sort();
        return Math.Max(1.0, land[(int)((1.0 - riverFraction) * (land.Count - 1))]);
    }

    /// <summary>A flat map cannot carry a line from one edge to the other, so it is cut there.</summary>
    private static List<Reach> Split(IReadOnlyList<RiverLine> source, bool eastWestPeriodic)
    {
        var reaches = new List<Reach>(source.Count);

        foreach (RiverLine line in source)
        {
            int from = 0;
            for (int point = 1; point < line.Count; point++)
            {
                if (eastWestPeriodic || !CrossesTheSeam(line, point)) continue;
                if (point - from >= 2) reaches.Add(new Reach(line, from, point - 1));
                from = point;
            }

            if (line.Count - from >= 2) reaches.Add(new Reach(line, from, line.Count - 1));
        }

        return reaches;
    }

    private static bool CrossesTheSeam(RiverLine line, int point) =>
        Math.Abs(line.X(point) - line.X(point - 1)) > RiverLine.Full / 2;

    /// <summary>The reach that begins where each one ends, or -1.</summary>
    private static int[] Successors(List<Reach> reaches)
    {
        var starts = new Dictionary<int, int>();
        for (int r = 0; r < reaches.Count; r++) starts.TryAdd(reaches[r].KeyOf(reaches[r].First), r);

        var next = new int[reaches.Count];
        for (int r = 0; r < reaches.Count; r++)
        {
            next[r] = starts.TryGetValue(reaches[r].KeyOf(reaches[r].Last), out int follower) && follower != r
                ? follower
                : -1;
        }

        return next;
    }

    /// <summary>The first other cell the water comes to after a reach has ended in this one.</summary>
    private static int Beyond(List<Reach> reaches, int[] next, int reach, int cell)
    {
        int at = next[reach];
        for (int step = 0; at >= 0 && step < reaches.Count; step++)
        {
            foreach (int other in reaches[at].Cells)
            {
                if (other != cell) return other;
            }

            at = next[at];
        }

        return -1;
    }

    /// <summary>
    /// River cells where two lines wide enough to be rivers share a point and the water goes on.
    /// </summary>
    private static bool[] Meetings(List<Reach> reaches, Grid grid, bool[] isRiver, double cut)
    {
        var arrivals = new Dictionary<int, int>();
        var goesOn = new HashSet<int>();

        foreach (Reach reach in reaches)
        {
            goesOn.Add(reach.KeyOf(reach.First));
            if (reach.Line.Width(reach.Last - 1) < cut) continue;

            int key = reach.KeyOf(reach.Last);
            arrivals[key] = arrivals.GetValueOrDefault(key) + 1;
        }

        // A tributary may also end in the middle of a longer line.
        foreach (Reach reach in reaches)
        {
            for (int point = reach.First + 1; point < reach.Last; point++)
            {
                int key = reach.KeyOf(point);
                if (!arrivals.TryGetValue(key, out int count)) continue;

                goesOn.Add(key);
                if (reach.Line.Width(point - 1) >= cut) arrivals[key] = count + 1;
            }
        }

        var isConfluence = new bool[isRiver.Length];
        foreach (Reach reach in reaches)
        {
            int key = reach.KeyOf(reach.Last);
            if (arrivals.GetValueOrDefault(key) < 2 || !goesOn.Contains(key)) continue;

            int cell = grid.CellAt(grid.X(reach.Line.X(reach.Last)), grid.Z(reach.Line.Z(reach.Last)));
            if (isRiver[cell]) isConfluence[cell] = true;
        }

        return isConfluence;
    }

    /// <summary>The pieces to draw: the true course of every river the grid knows.</summary>
    private static List<Hydrology.RiverSegment> Pieces(
        List<Reach> reaches, Grid grid, bool[] submerged, double cut, double widest)
    {
        var pieces = new List<Hydrology.RiverSegment>();
        if (widest <= 0.0) return pieces;

        void Add(double x0, double z0, double x1, double z1, double width)
        {
            var from = new Point2(Round(x0), Round(z0));
            var to = new Point2(Round(x1), Round(z1));
            if (from == to) return;

            double share = Math.Min(1.0, width / widest);
            pieces.Add(new Hydrology.RiverSegment(from.X, from.Z, to.X, to.Z, share * share));
        }

        foreach (Reach reach in reaches)
        {
            RiverLine line = reach.Line;

            for (int point = reach.First; point < reach.Last; point++)
            {
                double width = Math.Max(line.Width(point), line.Width(point + 1));
                if (width < cut) continue;

                double x0 = grid.X(line.X(point));
                double z0 = grid.Z(line.Z(point));
                double x1 = grid.XAfter(line, point);
                double z1 = grid.Z(line.Z(point + 1));

                if (submerged[grid.CellAt(x0, z0)] && submerged[grid.CellAt(x1, z1)]) continue;

                // A piece across the seam is drawn as two, each meeting its own edge.
                double edge = x1 > grid.East ? grid.East : grid.West;
                if (x1 >= grid.West && x1 <= grid.East)
                {
                    Add(x0, z0, x1, z1, width);
                    continue;
                }

                double at = z0 + ((z1 - z0) * (edge - x0) / (x1 - x0));
                double round = edge == grid.East ? grid.West - grid.East : grid.East - grid.West;
                Add(x0, z0, edge, at, width);
                Add(edge + round, at, x1 + round, z1, width);
            }
        }

        return pieces;
    }

    private static int Round(double value) => (int)Math.Floor(value + 0.5);

    /// <summary>A stretch of one line, and the cells it passes through in order.</summary>
    private sealed class Reach
    {
        public Reach(RiverLine line, int first, int last)
        {
            Line = line;
            First = first;
            Last = last;
        }

        public RiverLine Line { get; }

        public int First { get; }

        public int Last { get; }

        public List<int> Cells { get; } = new();

        /// <summary>The greatest width met during each stay in a cell.</summary>
        public List<double> Widths { get; } = new();

        public int KeyOf(int point) => (Line.X(point) << 16) | Line.Z(point);
    }

    private sealed class Grid
    {
        /// <summary>Steps per cell when walking a line, so no cell it crosses for long is missed.</summary>
        private const int StepsPerCell = 8;

        private readonly int _width;
        private readonly int _height;
        private readonly int _stride;
        private readonly TerrainBounds _bounds;
        private readonly bool _eastWestPeriodic;
        private readonly double _spanX;
        private readonly double _spanZ;

        public Grid(int width, int height, int stride, TerrainBounds bounds, bool eastWestPeriodic)
        {
            _width = width;
            _height = height;
            _stride = stride;
            _bounds = bounds;
            _eastWestPeriodic = eastWestPeriodic;
            _spanX = Math.Max(1, bounds.Width - 1);
            _spanZ = Math.Max(1, bounds.Height - 1);
        }

        public double West => _bounds.MinX;

        public double East => _bounds.MaxX;

        public double X(int position) => _bounds.MinX + (position * _spanX / RiverLine.Full);

        public double Z(int position) => _bounds.MinZ + (position * _spanZ / RiverLine.Full);

        /// <summary>Where the point after this one is, beyond the edge when the line crosses it.</summary>
        public double XAfter(RiverLine line, int point)
        {
            double x = X(line.X(point + 1));
            if (!_eastWestPeriodic || !CrossesTheSeam(line, point + 1)) return x;
            return line.X(point + 1) < line.X(point) ? x + _bounds.Width : x - _bounds.Width;
        }

        public int CellAt(double x, double z)
        {
            int i = (int)Math.Floor(((x - _bounds.MinX) / _stride) + 0.5);
            int j = (int)Math.Floor(((z - _bounds.MinZ) / _stride) + 0.5);

            if (_eastWestPeriodic)
            {
                i %= _width;
                if (i < 0) i += _width;
            }

            return (Math.Clamp(j, 0, _height - 1) * _width) + Math.Clamp(i, 0, _width - 1);
        }

        public void Walk(Reach reach)
        {
            RiverLine line = reach.Line;

            for (int point = reach.First; point < reach.Last; point++)
            {
                double x0 = X(line.X(point));
                double z0 = Z(line.Z(point));
                double dx = XAfter(line, point) - x0;
                double dz = Z(line.Z(point + 1)) - z0;

                double length = Math.Max(Math.Abs(dx), Math.Abs(dz));
                int steps = Math.Max(1, (int)Math.Ceiling(length * StepsPerCell / _stride));

                for (int step = point == reach.First ? 0 : 1; step <= steps; step++)
                {
                    double t = step / (double)steps;
                    int cell = CellAt(x0 + (dx * t), z0 + (dz * t));
                    double width = DetMath.Lerp(line.Width(point), line.Width(point + 1), t);

                    int last = reach.Cells.Count - 1;
                    if (last >= 0 && reach.Cells[last] == cell)
                    {
                        reach.Widths[last] = Math.Max(reach.Widths[last], width);
                    }
                    else
                    {
                        reach.Cells.Add(cell);
                        reach.Widths.Add(width);
                    }
                }
            }
        }
    }
}
