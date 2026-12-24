using HistoryEngine.Terrain;
using HistoryEngine.World;

namespace HistoryEngine.Serialization;

/// <summary>
/// Writes a planet's own elevation grid into the export, for drawing it on a globe.
/// </summary>
/// <remarks>
/// <para><see cref="TerrainRaster"/> describes any world in a small square of bytes. That is
/// enough for a flat map and not for a globe, where a reader turns the planet and zooms in. The
/// planet's original archive holds the detail but takes a hundred megabytes to say it, so the
/// first thing a reader saw was a blurred world that sharpened later.</para>
///
/// <para><b>Nothing is sampled.</b> The grid is the one the rasters were loaded from, so this
/// costs no terrain samples and the simulation cannot notice it.</para>
/// </remarks>
public static class PlanetRelief
{
    /// <summary>Widest grid written. A finer one is thinned to fit.</summary>
    public const int MaxWidth = 1024;

    /// <summary>
    /// The planet's relief, or null for a world that did not come from an equirectangular grid.
    /// </summary>
    public static ExportRelief? Build(WorldState world) =>
        world.Terrain.Source is RasterTerrainSampler ground ? Build(ground) : null;

    internal static ExportRelief? Build(RasterTerrainSampler ground)
    {
        // Two columns to a row of latitude is what makes a grid a whole planet.
        if (ground.GridWidth != ground.GridHeight * 2) return null;

        int step = 1;
        while (ground.GridWidth / step > MaxWidth) step++;
        int width = ground.GridWidth / step / 2 * 2;
        int height = width / 2;

        int cells = width * height;
        var elevation = new byte[cells * 2];
        var lakes = new byte[(cells + 7) / 8];

        for (int row = 0; row < height; row++)
        {
            int previous = 0;
            for (int column = 0; column < width; column++)
            {
                int index = (row * width) + column;
                double metres = ground.GridHeightAt(column * step, row * step);

                // Rounding must not move the shoreline: below zero is sea, zero and above is land.
                int whole = (int)Math.Floor(metres + 0.5);
                whole = metres < 0.0 ? Math.Min(-1, whole) : Math.Max(0, whole);
                whole = Math.Clamp(whole, short.MinValue, short.MaxValue);

                // Neighbours are alike, so steps between them compress far better than heights,
                // and better again with the nearly constant high bytes kept together.
                int change = whole - previous;
                previous = whole;
                elevation[index] = (byte)change;
                elevation[cells + index] = (byte)(change >> 8);

                if (metres >= 0.0 && ground.GridLakeAt(column * step, row * step))
                {
                    lakes[index >> 3] |= (byte)(1 << (index & 7));
                }
            }
        }

        return new ExportRelief(
            width, height, Convert.ToBase64String(elevation), Convert.ToBase64String(lakes));
    }
}
