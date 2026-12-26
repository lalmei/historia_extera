namespace HistoryEngine.Terrain;

/// <summary>
/// The latitudes a map runs between, in degrees: positive north, negative south.
/// </summary>
/// <remarks>
/// <para>A square map says nothing about how much of a planet it shows. Read as pole to pole, a
/// single continent cut out of a planet gets an equator through its middle, and the seasons of its
/// southern half come out reversed. A map that is only part of a world has to say so.</para>
///
/// <para>North is always the top edge. A cut from a southern hemisphere has to be turned round
/// first, or given negative latitudes and left as it is.</para>
/// </remarks>
public readonly record struct LatitudeSpan(double North, double South)
{
    /// <summary>What a map covers when nothing says otherwise.</summary>
    public static readonly LatitudeSpan PoleToPole = new(90.0, -90.0);

    public bool IsPoleToPole => this == PoleToPole;

    /// <summary>Whether the two edges are real latitudes, with the northern one on top.</summary>
    public bool IsValid => North <= 90.0 && South >= -90.0 && North > South;

    /// <summary>Latitude at a fraction of the way down the map, 0 at the north edge.</summary>
    public double At(double down) => North + ((South - North) * down);

    /// <summary>The same place as a fraction of the way down a map running pole to pole.</summary>
    /// <remarks>
    /// Hands a pole-to-pole map its own number back untouched, rather than through arithmetic that
    /// could move the last bit and with it every history already written.
    /// </remarks>
    public double OnWholeWorld(double down) =>
        IsPoleToPole ? down : (90.0 - At(down)) / 180.0;
}
