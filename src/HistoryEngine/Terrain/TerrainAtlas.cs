using HistoryEngine.Core;

namespace HistoryEngine.Terrain;

/// <summary>
/// The simulation's only view of terrain: a cached sparse lattice with interpolation
/// and on-demand local refinement.
/// </summary>
/// <remarks>
/// <para><b>The access pattern, in three tiers.</b></para>
/// <list type="number">
///   <item><description><see cref="SampleCoarse"/> — bilinear interpolation of the primed
///   lattice. Costs nothing and never samples. This is what broad questions use: is this
///   half of the continent habitable, which direction is warmer, roughly how good is this
///   region. The overwhelming majority of the simulation's terrain queries.</description></item>
///   <item><description><see cref="Refine"/> — batch-samples a small rectangle at a finer
///   stride. Used when a handful of candidate sites need comparing against each other,
///   which is a bounded number of times per founding decision, not per year.</description></item>
///   <item><description><see cref="SampleExact"/> — one true sample, memoised forever.
///   Used only for points that become permanent: a settlement's actual position, a
///   battlefield. Tens to low hundreds per run.</description></item>
/// </list>
///
/// <para><b>Why the tiers are the interesting part.</b> Any of the three phases could be
/// implemented with tier 3 alone, and in Phase 1 it would even be fast. The tiers exist so
/// that when the sampler underneath starts costing 1–2ms per point, the simulation's query
/// pattern does not have to change at all — which is the actual claim being tested, and
/// the reason this lands in Milestone 1 rather than alongside the Vintage Story work it is
/// for.</para>
///
/// <para><b>Priming is lazy but bulk.</b> The whole lattice is filled in a single
/// <see cref="ITerrainSampler.SampleBatch"/> call on first use, so a backend that can
/// amortise setup across a batch gets the chance to. On a 4096-unit world at the default
/// 256 stride that is 289 samples — about half a second in game, once.</para>
/// </remarks>
public sealed class TerrainAtlas
{
    /// <summary>Lattice spacing in world units. Must be a power of two.</summary>
    public const int DefaultStride = 256;

    /// <summary>
    /// Default hydrology grid spacing.
    /// </summary>
    /// <remarks>
    /// Chosen as the cheapest resolution that produces a recognisable river network: on a
    /// 4096-unit world this is a 65×65 grid, about 4,200 samples — roughly six seconds against
    /// Vintage Story's sampler, once, at world creation. Coarser than this and rivers break into
    /// disconnected fragments; finer buys detail the simulation cannot use.
    /// </remarks>
    public const int DefaultHydrologyStride = 64;

    private readonly ITerrainSampler _sampler;
    private readonly TerrainSample[] _lattice;
    private readonly Dictionary<long, TerrainSample> _exact = new();

    private bool _primed;
    private Hydrology? _hydrology;
    private Landform? _landform;

    public TerrainAtlas(
        ITerrainSampler sampler,
        int stride = DefaultStride,
        int hydrologyStride = DefaultHydrologyStride,
        bool eastWestPeriodic = false)
    {
        if (stride <= 0 || (stride & (stride - 1)) != 0)
        {
            throw new ArgumentOutOfRangeException(
                nameof(stride), stride, "Stride must be a positive power of two.");
        }

        if (hydrologyStride <= 0)
        {
            throw new ArgumentOutOfRangeException(
                nameof(hydrologyStride), hydrologyStride, "Hydrology stride must be positive.");
        }

        if (eastWestPeriodic
            && (sampler.Bounds.Width % stride != 0
                || sampler.Bounds.Width % hydrologyStride != 0))
        {
            throw new ArgumentException(
                "A periodic terrain width must align with both lattice strides.",
                nameof(sampler));
        }

        _sampler = sampler;
        Stride = stride;
        HydrologyStride = hydrologyStride;
        EastWestPeriodic = eastWestPeriodic;

        // The lattice spans the bounds inclusively at both edges, so interpolation
        // never needs to extrapolate.
        LatticeWidth = ((sampler.Bounds.Width + stride - 1) / stride) + 1;
        LatticeHeight = ((sampler.Bounds.Height + stride - 1) / stride) + 1;
        _lattice = new TerrainSample[LatticeWidth * LatticeHeight];
    }

    public TerrainBounds Bounds => _sampler.Bounds;

    /// <summary>
    /// The backend itself, for presentation that needs to know what the terrain came from.
    /// </summary>
    /// <remarks>Not a way to sample it: that goes through this class, which counts and caches.</remarks>
    internal ITerrainSampler Source =>
        _sampler is CountingTerrainSampler counted ? counted.Inner : _sampler;

    public TerrainCapabilities Capabilities => _sampler.Capabilities;

    public int Stride { get; }

    public int LatticeWidth { get; }

    public int LatticeHeight { get; }

    /// <summary>Number of exact points memoised so far. Diagnostic.</summary>
    public int ExactCacheCount => _exact.Count;

    /// <summary>
    /// Rivers and drainage, derived from the height lattice.
    /// </summary>
    /// <remarks>
    /// Never asked of the sampler. A point sampler fundamentally cannot answer "is there a
    /// river here" — the answer depends on the whole upstream catchment — and Vintage
    /// Story's sampler does not report rivers at all unless the Watersheds sampler is
    /// installed. Deriving them from height means rivers exist in all three phases and are
    /// always consistent with the terrain they run over.
    ///
    /// <para>Built on its own grid at <see cref="HydrologyStride"/> rather than the simulation
    /// lattice, so unlike the rest of this class it does cost samples: one bulk batch at world
    /// creation, memoised thereafter. See <see cref="Terrain.Hydrology"/> for why the lattice is too
    /// coarse to derive a river network from.</para>
    /// </remarks>
    public Hydrology Hydrology
    {
        get
        {
            EnsurePrimed();
            return _hydrology ??= Terrain.Hydrology.Build(this, HydrologyStride);
        }
    }

    /// <summary>
    /// How broken the country is, and where the passes through it are.
    /// </summary>
    /// <remarks>
    /// Built on the same grid as <see cref="Hydrology"/> and therefore free: that grid is memoised
    /// into the exact cache when hydrology is derived, so this re-reads points already in memory
    /// and samples nothing. Kept as a separate type rather than more members on hydrology because
    /// it is about the land rather than the water, and the two are only neighbours by resolution.
    /// </remarks>
    public Landform Landform
    {
        get
        {
            EnsurePrimed();
            return _landform ??= Terrain.Landform.Build(this, HydrologyStride);
        }
    }

    /// <summary>
    /// Grid spacing for hydrology, finer than <see cref="Stride"/>.
    /// </summary>
    /// <remarks>
    /// Rivers need their own resolution. The simulation lattice is deliberately coarse — at a
    /// 256-unit stride a 4096-unit world is a 17×17 grid, which cannot represent a river network at
    /// all; flow accumulation over it yields a handful of disconnected cells. Drainage is a
    /// fundamentally finer-grained phenomenon than "how good is this region", so it gets its own
    /// one-off grid rather than degrading the simulation lattice everywhere to suit it.
    /// </remarks>
    public int HydrologyStride { get; }

    /// <summary>Whether coordinates and neighbours wrap across the east/west seam.</summary>
    public bool EastWestPeriodic { get; }

    /// <summary>
    /// Batch-samples a full-world grid at <paramref name="stride"/> and memoises every point.
    /// </summary>
    /// <remarks>
    /// One bulk call, so a backend that amortises setup across a batch gets the chance to. Points
    /// land in the same cache the three access tiers use, so a later refinement or raster pass over
    /// the same coordinates is free.
    /// </remarks>
    public TerrainSample[] SampleGrid(int stride, out int columns, out int rows)
    {
        columns = ((Bounds.Width + stride - 1) / stride) + (EastWestPeriodic ? 0 : 1);
        rows = ((Bounds.Height + stride - 1) / stride) + 1;

        var points = new Point2[columns * rows];
        for (int j = 0; j < rows; j++)
        {
            for (int i = 0; i < columns; i++)
            {
                points[(j * columns) + i] = Normalize(
                    Bounds.MinX + (i * stride), Bounds.MinZ + (j * stride));
            }
        }

        var samples = new TerrainSample[points.Length];

        // Serve what is already cached; batch the rest in one call.
        var missing = new List<int>();
        for (int i = 0; i < points.Length; i++)
        {
            if (_exact.TryGetValue(PackKey(points[i].X, points[i].Z), out TerrainSample cached))
            {
                samples[i] = cached;
            }
            else
            {
                missing.Add(i);
            }
        }

        if (missing.Count > 0)
        {
            var toSample = new Point2[missing.Count];
            for (int i = 0; i < missing.Count; i++) toSample[i] = points[missing[i]];

            var fetched = new TerrainSample[missing.Count];
            _sampler.SampleBatch(toSample, fetched);

            for (int i = 0; i < missing.Count; i++)
            {
                samples[missing[i]] = fetched[i];
                _exact[PackKey(toSample[i].X, toSample[i].Z)] = fetched[i];
            }
        }

        return samples;
    }

    /// <summary>Fills the lattice if it has not been filled yet.</summary>
    public void EnsurePrimed()
    {
        if (_primed) return;

        int count = _lattice.Length;
        var points = new Point2[count];

        for (int j = 0; j < LatticeHeight; j++)
        {
            for (int i = 0; i < LatticeWidth; i++)
            {
                // Normalize so the inclusive far edge clamps or wraps back to the seam.
                Point2 p = Normalize(
                    Bounds.MinX + (i * Stride),
                    Bounds.MinZ + (j * Stride));
                points[(j * LatticeWidth) + i] = p;
            }
        }

        _sampler.SampleBatch(points, _lattice);
        _primed = true;
    }

    /// <summary>The lattice node at grid position (i, j).</summary>
    public TerrainSample LatticeAt(int i, int j)
    {
        EnsurePrimed();

        int ci = i < 0 ? 0 : i >= LatticeWidth ? LatticeWidth - 1 : i;
        int cj = j < 0 ? 0 : j >= LatticeHeight ? LatticeHeight - 1 : j;
        return _lattice[(cj * LatticeWidth) + ci];
    }

    /// <summary>The world coordinate of lattice node (i, j).</summary>
    public Point2 LatticeToWorld(int i, int j) =>
        new(Bounds.MinX + (i * Stride), Bounds.MinZ + (j * Stride));

    /// <summary>
    /// Interpolated terrain. Free — never samples.
    /// </summary>
    /// <remarks>
    /// Continuous fields are bilinear. <see cref="WaterKind"/> cannot be averaged, so ocean
    /// follows the interpolated height and anything else takes the nearest node's value.
    /// That makes coarse water reliable at the scale of the lattice and vague below it,
    /// which is the right trade for the broad questions this tier answers — anything that
    /// turns into a permanent decision should use <see cref="SampleExact"/>.
    /// </remarks>
    public TerrainSample SampleCoarse(int x, int z)
    {
        EnsurePrimed();

        Point2 at = Normalize(x, z);

        double fx = (at.X - Bounds.MinX) / (double)Stride;
        double fz = (at.Z - Bounds.MinZ) / (double)Stride;

        int i0 = (int)Math.Floor(fx);
        int j0 = (int)Math.Floor(fz);

        if (i0 < 0) i0 = 0;
        if (j0 < 0) j0 = 0;
        if (i0 > LatticeWidth - 2) i0 = Math.Max(0, LatticeWidth - 2);
        if (j0 > LatticeHeight - 2) j0 = Math.Max(0, LatticeHeight - 2);

        double tx = DetMath.Clamp01(fx - i0);
        double tz = DetMath.Clamp01(fz - j0);

        TerrainSample s00 = LatticeAt(i0, j0);
        TerrainSample s10 = LatticeAt(i0 + 1, j0);
        TerrainSample s01 = LatticeAt(i0, j0 + 1);
        TerrainSample s11 = LatticeAt(i0 + 1, j0 + 1);

        float height = Bilinear(s00.Height, s10.Height, s01.Height, s11.Height, tx, tz);

        // Nearest node, for the fields that do not average meaningfully.
        TerrainSample nearest = (tx < 0.5, tz < 0.5) switch
        {
            (true, true) => s00,
            (false, true) => s10,
            (true, false) => s01,
            (false, false) => s11,
        };

        WaterKind water = height < 0f
            ? WaterKind.Ocean
            : nearest.Water == WaterKind.Ocean ? WaterKind.None : nearest.Water;

        return new TerrainSample(
            Height: height,
            Temperature: Bilinear(s00.Temperature, s10.Temperature, s01.Temperature, s11.Temperature, tx, tz),
            Rainfall: Bilinear(s00.Rainfall, s10.Rainfall, s01.Rainfall, s11.Rainfall, tx, tz),
            GeologicActivity: Bilinear(s00.GeologicActivity, s10.GeologicActivity, s01.GeologicActivity, s11.GeologicActivity, tx, tz),
            ForestDensity: Bilinear(s00.ForestDensity, s10.ForestDensity, s01.ForestDensity, s11.ForestDensity, tx, tz),
            ShrubDensity: Bilinear(s00.ShrubDensity, s10.ShrubDensity, s01.ShrubDensity, s11.ShrubDensity, tx, tz),
            Water: water)
        {
            MeasuredOre = s00.MeasuredOre is float o00 && s10.MeasuredOre is float o10
                && s01.MeasuredOre is float o01 && s11.MeasuredOre is float o11
                ? Bilinear(o00, o10, o01, o11, tx, tz)
                : null,
        };
    }

    /// <summary>
    /// The ore richness that at least <paramref name="share"/> of the land in
    /// <paramref name="area"/> reaches, or null when the backend measures no ore. Costs no sample.
    /// </summary>
    public double? OreReachedBy(TerrainBounds area, double share) => _sampler.OreReachedBy(area, share);

    /// <summary>The backend's own rivers, or null when they have to be derived. Costs no sample.</summary>
    public IReadOnlyList<RiverLine>? RiverLines => _sampler.Rivers;

    /// <summary>
    /// A true sample of one point, memoised permanently.
    /// </summary>
    /// <remarks>
    /// Reserve this for coordinates that become part of the historical record. Calling it
    /// in a loop over settlements or years is exactly the pattern the sample budget test
    /// exists to catch.
    /// </remarks>
    public TerrainSample SampleExact(int x, int z)
    {
        Point2 p = Normalize(x, z);
        long key = PackKey(p.X, p.Z);

        if (_exact.TryGetValue(key, out TerrainSample cached))
        {
            return cached;
        }

        TerrainSample sample = _sampler.Sample(p.X, p.Z);
        _exact[key] = sample;
        return sample;
    }

    /// <summary>One true sample that leaves no trace: neither remembered nor counted.</summary>
    /// <remarks>
    /// For showing a world to somebody while it is simulated. What has been sampled is part of the
    /// export and of the saved state, so looking through <see cref="SampleExact"/> would make a
    /// watched run a different file from an unwatched one. The simulation must never use this.
    /// </remarks>
    internal TerrainSample Glance(int x, int z)
    {
        Point2 p = Normalize(x, z);
        ITerrainSampler uncounted = _sampler is CountingTerrainSampler counter ? counter.Inner : _sampler;
        return uncounted.Sample(p.X, p.Z);
    }

    /// <summary>
    /// Batch-samples a rectangle at <paramref name="stride"/> and memoises the results, so
    /// subsequent <see cref="SampleExact"/> calls inside it are free.
    /// </summary>
    /// <remarks>
    /// The intended shape of a siting decision: refine once around a candidate area, then
    /// score many positions inside it at no further cost. Points already cached are skipped,
    /// so overlapping refinements do not re-sample.
    /// </remarks>
    /// <returns>How many points were newly sampled.</returns>
    public int Refine(TerrainBounds area, int stride)
    {
        if (stride <= 0)
        {
            throw new ArgumentOutOfRangeException(nameof(stride), stride, "Stride must be positive.");
        }

        var points = new List<Point2>();

        for (int z = area.MinZ; z < area.MaxZ; z += stride)
        {
            for (int x = area.MinX; x < area.MaxX; x += stride)
            {
                Point2 p = Normalize(x, z);
                if (!_exact.ContainsKey(PackKey(p.X, p.Z)))
                {
                    points.Add(p);
                }
            }
        }

        if (points.Count == 0) return 0;

        var results = new TerrainSample[points.Count];
        Point2[] array = points.ToArray();
        _sampler.SampleBatch(array, results);

        for (int i = 0; i < array.Length; i++)
        {
            _exact[PackKey(array[i].X, array[i].Z)] = results[i];
        }

        return array.Length;
    }

    /// <summary>
    /// Refines <paramref name="area"/> and yields every point in it with its sample.
    /// </summary>
    /// <remarks>
    /// The intended way to evaluate candidate sites, and the reason it exists as one call:
    /// refining and then scoring at coordinates that do not land on the refined grid would
    /// miss the cache on every point and issue a fresh sample each time — the exact mistake
    /// the tiered design is meant to prevent, made while apparently using the tiers correctly.
    /// Iterating what was refined makes that impossible.
    /// </remarks>
    public IEnumerable<KeyValuePair<Point2, TerrainSample>> RefinedPoints(
        TerrainBounds area, int stride)
    {
        Refine(area, stride);

        for (int z = area.MinZ; z < area.MaxZ; z += stride)
        {
            for (int x = area.MinX; x < area.MaxX; x += stride)
            {
                Point2 p = Normalize(x, z);
                yield return new KeyValuePair<Point2, TerrainSample>(p, _exact[PackKey(p.X, p.Z)]);
            }
        }
    }

    /// <summary>Every place sampled exactly so far, as packed coordinates in ascending order.</summary>
    /// <remarks>
    /// What a saved run has to remember of the ground: which places it has looked at, not what it
    /// saw there. A sampler gives the same answer for the same place, so the answers are read
    /// again by <see cref="Restore"/> rather than stored.
    /// </remarks>
    internal long[] SampledPlaces()
    {
        var places = new long[_exact.Count];
        _exact.Keys.CopyTo(places, 0);
        Array.Sort(places);
        return places;
    }

    /// <summary>Refills the cache with places an earlier session of the same run had sampled.</summary>
    internal void Restore(long[] places)
    {
        EnsurePrimed();

        var points = new Point2[places.Length];
        for (int i = 0; i < places.Length; i++)
        {
            points[i] = new Point2(unchecked((int)(places[i] >> 32)), unchecked((int)places[i]));
        }

        var samples = new TerrainSample[points.Length];
        _sampler.SampleBatch(points, samples);
        for (int i = 0; i < places.Length; i++) _exact[places[i]] = samples[i];
    }

    private static float Bilinear(float v00, float v10, float v01, float v11, double tx, double tz)
    {
        double top = DetMath.Lerp(v00, v10, tx);
        double bottom = DetMath.Lerp(v01, v11, tx);
        return (float)DetMath.Lerp(top, bottom, tz);
    }

    private static long PackKey(int x, int z) => ((long)(uint)x << 32) | (uint)z;

    private Point2 Normalize(int x, int z) => Bounds.Normalize(x, z, EastWestPeriodic);
}
