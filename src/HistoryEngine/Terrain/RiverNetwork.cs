using System.Text.Json;

namespace HistoryEngine.Terrain;

/// <summary>A terrain backend that may know where its rivers run.</summary>
internal interface IRiverSource
{
    /// <summary>The backend's own rivers, or null for <see cref="Hydrology"/> to derive them.</summary>
    RiverNetwork? Rivers { get; }
}

/// <summary>
/// Rivers another generator already worked out, as lines that run downstream.
/// </summary>
/// <remarks>
/// Lines rather than a raster plane, because what history asks of a river is where it goes next. A
/// channel a pixel wide does not survive being resampled onto a grid six hundred kilometres a cell.
/// </remarks>
internal sealed class RiverNetwork
{
    /// <summary>
    /// A point on a river, as fractions of the world from its north-west corner, and the water
    /// passing it in cubic metres a second.
    /// </summary>
    internal readonly record struct Point(double U, double V, double Flow);

    private RiverNetwork(IReadOnlyList<IReadOnlyList<Point>> reaches) => Reaches = reaches;

    public IReadOnlyList<IReadOnlyList<Point>> Reaches { get; }

    private sealed record Document
    {
        public double[][]? Reaches { get; init; }
    }

    /// <summary>Reads <c>{ "reaches": [[u, v, flow, u, v, flow, …], …] }</c>.</summary>
    public static RiverNetwork Read(byte[] json, JsonSerializerOptions options)
    {
        double[][] lines = JsonSerializer.Deserialize<Document>(json, options)?.Reaches
            ?? throw new FormatException("a river layer needs 'reaches'.");

        var reaches = new List<IReadOnlyList<Point>>(lines.Length);
        foreach (double[]? line in lines)
        {
            if (line is null || line.Length < 6 || line.Length % 3 != 0)
            {
                throw new FormatException("a reach is two or more points of u, v and flow.");
            }

            var points = new Point[line.Length / 3];
            for (int i = 0; i < points.Length; i++)
            {
                var point = new Point(line[3 * i], line[(3 * i) + 1], line[(3 * i) + 2]);
                if (point.U is not (>= 0.0 and <= 1.0) || point.V is not (>= 0.0 and <= 1.0)
                    || !double.IsFinite(point.Flow) || point.Flow <= 0.0)
                {
                    throw new FormatException("a river point lies off the map or carries no water.");
                }

                points[i] = point;
            }

            reaches.Add(points);
        }

        return new RiverNetwork(reaches);
    }
}
