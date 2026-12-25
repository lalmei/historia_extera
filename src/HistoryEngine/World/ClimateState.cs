using HistoryEngine.Core;
using HistoryEngine.Terrain;

namespace HistoryEngine.World;

/// <summary>What a great period of the climate was like. Explicit values: part of the export format.</summary>
public enum ClimateKind
{
    Cold = 0,
    Warm = 1,
    Dry = 2,
    Wet = 3,
}

/// <summary>A run of years far enough from the ordinary that people gave it a name.</summary>
public sealed class ClimatePeriod
{
    public ClimatePeriod(string name, ClimateKind kind, int startYear)
    {
        Name = name;
        Kind = kind;
        StartYear = startYear;
    }

    public string Name { get; }

    public ClimateKind Kind { get; }

    public int StartYear { get; }

    public int? EndYear { get; set; }
}

/// <summary>An eruption whose ash dimmed the sun for the summers after it.</summary>
public sealed record AshVeil(EntityId SettlementId, int Year);

/// <summary>What <see cref="WorldFeatures.Climate"/> remembers.</summary>
/// <remarks>
/// <para>The swings themselves are a pure function of the seed and of the years since the record opened, see
/// <see cref="Swing"/>. They are kept year by year because the ash of an eruption is added to them, and that
/// is something that happened.</para>
/// <para>Everything is measured from the climate the planet has when the record opens, which is the one the
/// map shows: no difference in the first year, and the full swing only after <see cref="OpeningYears"/>.</para>
/// </remarks>
public sealed class ClimateState
{
    /// <summary>Years the first swing takes to reach its full size.</summary>
    private const double OpeningYears = 50.0;

    /// <summary>The most a year's harvest moves because of the climate, either way.</summary>
    private const double MostShift = 0.20;

    /// <summary>What the ash of an eruption takes from the three summers after it, in degrees.</summary>
    private static readonly double[] AshCooling = { 1.8, 1.0, 0.4 };

    private readonly int _startYear;

    public ClimateState(int startYear) => _startYear = startYear;

    /// <summary>Degrees warmer than when the record opened, one entry a year.</summary>
    public List<double> Warmth { get; } = new();

    /// <summary>Rain beyond that of the opening year, as a share of it, one entry a year.</summary>
    public List<double> Rain { get; } = new();

    public List<ClimatePeriod> Periods { get; } = new();

    public List<AshVeil> Veils { get; } = new();

    /// <summary>What the climate has been leaning to, and for how many years without a break.</summary>
    public ClimateKind Leaning { get; set; }

    public int LeaningYears { get; set; }

    /// <summary>The warmth and rain of a year before any ash, as differences from the opening year.</summary>
    /// <remarks>
    /// One long wave of a few centuries and one shorter of some decades, for each of the two. They are drawn
    /// apart, so a cold century may be a dry one or a wet one.
    /// </remarks>
    public static (double Warmth, double Rain) Swing(ulong seed, int age)
    {
        double opening = DetMath.SmoothStep(DetMath.Clamp01(age / OpeningYears));
        return (
            opening * ((1.5 * Wave(seed, "climate.warmth.long", age / 170.0))
                + (0.55 * Wave(seed, "climate.warmth.short", age / 45.0))),
            opening * ((0.17 * Wave(seed, "climate.rain.long", age / 140.0))
                + (0.07 * Wave(seed, "climate.rain.short", age / 35.0))));
    }

    private static double Wave(ulong seed, string label, double at) =>
        ValueNoise.Sample(Hash.Combine(seed, Hash.OfString(label)), at, 0.0);

    /// <summary>Writes the year down, with the ash still in the air.</summary>
    public void Open(ulong seed, int year)
    {
        (double warmth, double rain) = Swing(seed, year - _startYear);
        foreach (AshVeil veil in Veils)
        {
            int since = year - veil.Year - 1;
            if (since >= 0 && since < AshCooling.Length) warmth -= AshCooling[since];
        }

        Warmth.Add(warmth);
        Rain.Add(rain);
    }

    /// <summary>The harvest of a region, given what the climate of the year does to that kind of country.</summary>
    public double Bend(Region region, int year, double quality)
    {
        int at = year - _startYear;
        if (at < 0 || at >= Warmth.Count) return quality;
        return DetMath.Clamp01(quality + Shift(region, Warmth[at], Rain[at]));
    }

    /// <summary>What a warmer and wetter climate adds to the harvest of a region, or takes from it.</summary>
    /// <remarks>
    /// A degree is worth most where the summers are barely long enough, which is far from the equator or high
    /// up, and hurts where the heat is already the trouble. Rain is worth most in dry country and drowns the
    /// fields of the wettest.
    /// </remarks>
    public static double Shift(Region region, double warmth, double rain)
    {
        double degree = 0.008
            + (0.075 * DetMath.InverseLerp(14.0, 2.0, region.Temperature))
            + (0.035 * DetMath.InverseLerp(700.0, 1700.0, region.MeanHeight))
            - (0.050 * DetMath.InverseLerp(19.0, 27.0, region.Temperature));
        double tenth = 0.008
            + (0.065 * DetMath.InverseLerp(0.55, 0.20, region.Rainfall))
            - (0.045 * DetMath.InverseLerp(0.70, 0.95, region.Rainfall));
        return DetMath.Clamp((warmth * degree) + (rain * 10.0 * tenth), -MostShift, MostShift);
    }
}
