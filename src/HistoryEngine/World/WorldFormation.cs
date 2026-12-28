using HistoryEngine.Core;

namespace HistoryEngine.World;

/// <summary>What was happening to the world at one stage of its formation.</summary>
public enum FormationStageKind
{
    /// <summary>Gas and dust around the young star.</summary>
    Disk,
    Planetesimals,
    /// <summary>Small rival planets, merging. Planets only.</summary>
    Embryos,
    /// <summary>The giant this world orbits. Moons only.</summary>
    HostGiant,
    /// <summary>The cloud around that giant gathers into the world. Moons only.</summary>
    MoonCloud,
    GiantImpact,
    /// <summary>Debris of the impact gathers into the world's own moons.</summary>
    HomeMoons,
    MagmaOcean,
    FirstRain,
    Bombardment,
    Continents,
    Life,
    Oxygen,
    /// <summary>One supercontinent, about to break up. A planet's plate simulation starts here.</summary>
    Supercontinent,
    /// <summary>From the first animals to the first people, while the plates move.</summary>
    ComplexLife,
}

/// <summary>One stage, dated from the birth of the star.</summary>
/// <param name="MassEarth">The body the stage is about, where it is about one.</param>
/// <param name="Count">How many bodies, where it is about several.</param>
public sealed record FormationStage(
    FormationStageKind Kind,
    double StartMyr,
    double DurationMyr,
    double? MassEarth = null,
    int? Count = null);

/// <summary>
/// How the world came to be, from the dust to the land its plates start with and the first animals on it.
/// </summary>
/// <remarks>
/// <para>An account rather than a simulation. The magma ocean and the first rain are heat budgets
/// worked from this world's own mass, size and sunlight; the rest is rolled inside ranges usual
/// for rocky worlds and fitted between its birth and its supercontinent.</para>
///
/// <para>It is worked out when asked for and never stored on the world, on a seed stream of its
/// own, so it can be revised without moving a planet, a person or a saved state.</para>
/// </remarks>
public static class WorldFormation
{
    /// <summary>
    /// How long the plates have been moving since the supercontinent. The viewer simulates this
    /// long a plate history: <c>evolutionURL</c> in <c>viewer/src/app/evolution/planet.ts</c>.
    /// </summary>
    public const double PlateHistoryMyr = 1200.0;

    /// <summary>
    /// How long before the present complex life can have begun, and the likeliest. The mean is 500.
    /// The viewer rolls the same in <c>viewer/src/app/evolution/lifeStory.ts</c>.
    /// </summary>
    public const double ShortestComplexLifeMyr = 300.0;
    public const double LikeliestComplexLifeMyr = 400.0;
    public const double LongestComplexLifeMyr = 800.0;

    private const double EarthMassKg = 5.972e24;
    private const double EarthAreaM2 = 5.10e14;
    private const double SecondsPerMyr = 3.156e13;

    /// <summary>Most heat a steam atmosphere lets out, in W/m².</summary>
    private const double SteamLimit = 280.0;

    /// <summary>Heat a kilogram of molten mantle gives up in freezing and cooling, in J.</summary>
    private const double MeltHeat = 2.2e6;

    /// <summary>Heat a kilogram of steam gives up in falling as rain, in J.</summary>
    private const double SteamHeat = 2.26e6;

    /// <summary>Water per unit of world mass: Earth's oceans to Earth's mass.</summary>
    private const double OceanShare = 2.3e-4;

    public static IReadOnlyList<FormationStage> From(ulong seed, WorldCosmology world)
    {
        IRng rng = new Pcg32(Hash.Combine(seed, Hash.OfString("world.formation")));
        var stages = new List<FormationStage>();

        double impact = world.Chronology.WorldFormationDelayMyr;
        double gas = rng.NextDouble(3.0, 8.0);
        stages.Add(new(FormationStageKind.Disk, 0.0, gas));

        double grains = rng.NextDouble(0.1, 0.5);
        stages.Add(new(FormationStageKind.Planetesimals, grains, rng.NextDouble(0.3, 1.0)));

        double growth = rng.NextDouble(0.6, 1.5);
        if (world.Kind == WorldKind.Moon)
        {
            double full = gas * rng.NextDouble(0.6, 0.9);
            stages.Add(new(FormationStageKind.HostGiant, growth, full - growth, world.ParentGiantMassEarth));
            stages.Add(new(
                FormationStageKind.MoonCloud, full, rng.NextDouble(0.1, 1.0), world.WorldMassEarth));
        }
        else
        {
            // Rivals of about a tenth of an Earth: the size growth stalls at before they collide.
            int rivals = Math.Max(3, (int)(world.WorldMassEarth / rng.NextDouble(0.05, 0.12)));
            stages.Add(new(FormationStageKind.Embryos, growth, impact - growth, Count: rivals));
        }

        stages.Add(new(
            FormationStageKind.GiantImpact, impact, 0.0,
            world.WorldMassEarth * rng.NextDouble(0.04, 0.14)));

        if (world.Kind == WorldKind.Planet && world.HomeMoons.Count > 0)
        {
            double largest = 0.0;
            foreach (SystemMoon moon in world.HomeMoons) largest = Math.Max(largest, moon.MassEarth);
            stages.Add(new(
                FormationStageKind.HomeMoons, impact, rng.NextDouble(0.0001, 0.01),
                largest, world.HomeMoons.Count));
        }

        // Everything later has to fit before the plates start, on the youngest worlds too.
        double plates = (world.Chronology.StarFormationLookbackGyr * 1000.0) - PlateHistoryMyr;
        double quiet = plates - impact;

        // The surface loses what a steam atmosphere lets through, less the sunlight it takes in.
        // The star was then about 70% as bright.
        double sunlight = 1361.0 * world.LuminositySolar * 0.7 * (1.0 - world.BondAlbedo)
            / (4.0 * world.OrbitalDistanceAu * world.OrbitalDistanceAu);
        double area = EarthAreaM2 * world.WorldRadiusEarth * world.WorldRadiusEarth;
        double loss = Math.Max(25.0, SteamLimit - sunlight) * area;
        double mass = world.WorldMassEarth * EarthMassKg;

        double freezing = Math.Min(
            mass * (1.0 - world.CoreMassFraction) * MeltHeat / loss / SecondsPerMyr,
            quiet * 0.2);
        stages.Add(new(FormationStageKind.MagmaOcean, impact, freezing));

        double raining = mass * OceanShare * rng.NextDouble(0.6, 1.6) * SteamHeat / loss / SecondsPerMyr;
        double rain = impact + freezing;
        stages.Add(new(FormationStageKind.FirstRain, rain, raining));

        double wet = rain + raining;
        double left = plates - wet;
        stages.Add(new(FormationStageKind.Bombardment, wet, left * rng.NextDouble(0.10, 0.20)));

        double land = wet + (left * rng.NextDouble(0.12, 0.25));
        double life = wet + (left * rng.NextDouble(0.28, 0.45));
        double air = wet + (left * rng.NextDouble(0.55, 0.80));
        stages.Add(new(FormationStageKind.Continents, land, plates - land));
        stages.Add(new(FormationStageKind.Life, life, 0.0));
        stages.Add(new(FormationStageKind.Oxygen, air, (plates - air) * rng.NextDouble(0.4, 0.9)));
        stages.Add(new(FormationStageKind.Supercontinent, plates, 0.0));

        // It lasts until the present, where its people are.
        double complex = ComplexLifeMyr(seed);
        stages.Add(new(FormationStageKind.ComplexLife, plates + PlateHistoryMyr - complex, complex));
        return stages;
    }

    /// <summary>
    /// How long this world's people took to arise from its first complex life: a triangular roll
    /// on a stream of its own, so no other date moves with it.
    /// </summary>
    public static double ComplexLifeMyr(ulong seed)
    {
        double roll = new Pcg32(Hash.Combine(seed, Hash.OfString("world.complex-life"))).NextDouble();
        const double Span = LongestComplexLifeMyr - ShortestComplexLifeMyr;
        const double Rise = LikeliestComplexLifeMyr - ShortestComplexLifeMyr;
        return roll < Rise / Span
            ? ShortestComplexLifeMyr + Math.Sqrt(roll * Span * Rise)
            : LongestComplexLifeMyr - Math.Sqrt((1.0 - roll) * Span * (Span - Rise));
    }
}
