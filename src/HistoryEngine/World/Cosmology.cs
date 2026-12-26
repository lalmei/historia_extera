using System.Globalization;
using HistoryEngine.Core;

namespace HistoryEngine.World;

/// <summary>Spectral type of the host star. All four classes can host liquid-water worlds on the main sequence.</summary>
public enum StarSpectralClass
{
    M = 0,
    K = 1,
    G = 2,
    F = 3,
}

/// <summary>Role of a non-habitable body in the same system as the history world.</summary>
public enum CompanionRole
{
    /// <summary>Rocky world inward of the habitable zone (Mercury/Venus analog).</summary>
    InnerRocky = 0,

    /// <summary>
    /// Gas giant beyond the snow line. Scatters leftover planetesimals so the habitable
    /// world is not late-bombarded for gigayears.
    /// </summary>
    ShepherdGiant = 1,

    /// <summary>Ice giant outward of the shepherd (Uranus/Neptune analog).</summary>
    OuterIceGiant = 2,

    /// <summary>A second gas giant outside the shepherd, the way Saturn trails Jupiter.</summary>
    OuterGasGiant = 3,

    /// <summary>
    /// The giant the history world orbits, when the world is a moon. It sits at the habitable
    /// orbit rather than past the snow line, and the world is inside its Hill sphere by
    /// construction rather than separated from it.
    /// </summary>
    HostGiant = 4,
}

/// <summary>
/// A planet that is not the history world, placed for dynamical consistency. Giants carry the
/// appearance and the moon family that make them worth looking up at; rocky companions leave both
/// empty.
/// </summary>
public sealed record CompanionPlanet(
    CompanionRole Role,
    double SemiMajorAxisAu,
    double MassEarth,
    double RadiusEarth,
    double OrbitalPeriodDays,
    GiantAppearance? Appearance = null,
    IReadOnlyList<SystemMoon>? Moons = null)
{
    /// <summary>Declared rather than positional so an absent family is an empty list, never null.</summary>
    public IReadOnlyList<SystemMoon> Moons { get; init; } = Moons ?? Array.Empty<SystemMoon>();

    public bool IsGiant => Role is CompanionRole.ShepherdGiant
        or CompanionRole.OuterGasGiant
        or CompanionRole.OuterIceGiant
        or CompanionRole.HostGiant;

    public PlanetRing? Ring => Appearance?.Ring;

    /// <summary>English label for the role, e.g. "shepherd giant".</summary>
    public string RoleLabel => Role switch
    {
        CompanionRole.InnerRocky => "inner rocky world",
        CompanionRole.ShepherdGiant => "shepherd giant",
        CompanionRole.OuterGasGiant => "outer gas giant",
        CompanionRole.OuterIceGiant => "outer ice giant",
        CompanionRole.HostGiant => "host giant",
        _ => Role.ToString(),
    };

    /// <summary>
    /// Written out because the moon family is a list, and a record's generated equality would
    /// compare list references. Two rolls of the same seed build two lists, so a planet would
    /// stop equalling itself — which is exactly what the determinism tests check.
    /// </summary>
    public bool Equals(CompanionPlanet? other)
    {
        if (other is null) return false;
        if (ReferenceEquals(this, other)) return true;

        return Role == other.Role
               && SemiMajorAxisAu.Equals(other.SemiMajorAxisAu)
               && MassEarth.Equals(other.MassEarth)
               && RadiusEarth.Equals(other.RadiusEarth)
               && OrbitalPeriodDays.Equals(other.OrbitalPeriodDays)
               && Appearance == other.Appearance
               && Moons.SequenceEqual(other.Moons);
    }

    public override int GetHashCode()
    {
        var hash = new HashCode();
        hash.Add(Role);
        hash.Add(SemiMajorAxisAu);
        hash.Add(MassEarth);
        hash.Add(RadiusEarth);
        hash.Add(OrbitalPeriodDays);
        hash.Add(Appearance);
        foreach (SystemMoon moon in Moons)
        {
            hash.Add(moon);
        }

        return hash.ToHashCode();
    }
}

/// <summary>
/// One satellite of a primary — the parent giant when history is set on a moon, a companion giant,
/// or the history world itself. Distances are in Earth radii from the primary's centre, so a family
/// reads against the same ruler as the Roche limit and the Hill sphere that bracket it.
/// </summary>
public sealed record SystemMoon(
    int Index,
    double OrbitalDistanceEarthRadii,
    double MassEarth,
    double RadiusEarth,
    double DayLengthDays,
    bool Habitable,
    string? Name = null)
{
    /// <summary>The moon's name, or its numeral — the way an unnamed moon is written.</summary>
    public string DisplayName => Name ?? Numeral(Index);

    private static string Numeral(int index)
    {
        string[] numerals = { "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X" };
        return index >= 1 && index <= numerals.Length
            ? numerals[index - 1]
            : index.ToString(CultureInfo.InvariantCulture);
    }
}

/// <summary>A small icy body on an eccentric orbit, rolled for flavour after the planets are placed.</summary>
public sealed record SystemComet(
    int Index,
    double PerihelionAu,
    double AphelionAu,
    double Eccentricity,
    double InclinationDeg,
    double ArgumentOfPeriapsisRad,
    double OrbitalPeriodDays,
    double NucleusRadiusKm,
    double MassEarth)
{
    public double SemiMajorAxisAu => 0.5 * (PerihelionAu + AphelionAu);
}

/// <summary>Outcome of one consistency check in the habitable-world pipeline.</summary>
public sealed record CosmologyCheck(string Label, bool Passed, string Detail);

/// <summary>
/// Procedurally derived star-system parameters for a habitable planet or exomoon.
/// </summary>
/// <remarks>
/// <para>Built once from the seed before any civilization is founded. The same seed always
/// produces the same cosmology regardless of simulation length or civ count. The host galaxy
/// is rolled on a separate stream, so adding it cannot reshuffle the star or the habitable
/// body.</para>
///
/// <para>The five-step pipeline follows mass–luminosity, habitable-zone placement, body
/// mass/radius, optional tidal dynamics for moons, and an albedo/greenhouse energy balance.
/// Parameters are adjusted until liquid water is viable: star lifespan above 2 Gyr, orbit
/// inside the HZ, escape velocity above 7 km/s, and surface temperature between 273 K and
/// 343 K. Moons additionally require a day length under seven Earth days and an orbit
/// outside the Roche limit. The host galaxy is the same idea one scale up: a habitable
/// annulus with enough iron for a terrestrial crust.</para>
/// </remarks>
public sealed record WorldCosmology(
    StarSpectralClass StarClass,
    WorldKind Kind,
    double StarMassSolar,
    double StarRadiusSolar,
    double LuminositySolar,
    double StarLifespanGyr,
    double HabitableZoneInnerAu,
    double HabitableZoneOuterAu,
    double OrbitalDistanceAu,
    double OrbitalPeriodDays,
    double WorldMassEarth,
    double WorldRadiusEarth,
    double MeanDensityEarth,
    double BulkIronMassFraction,
    double CoreMassFraction,
    double SurfaceGravityG,
    double EscapeVelocityKmS,
    double BondAlbedo,
    double GreenhouseDeltaC,
    double EquilibriumTempK,
    double SurfaceTempK,
    double? ParentGiantMassEarth,
    double? MoonOrbitalDistanceEarthRadii,
    double? MoonDayLengthDays,
    double? RocheLimitEarthRadii,
    double SnowLineAu,
    IReadOnlyList<CompanionPlanet> Companions,
    IReadOnlyList<SystemMoon> Moons,
    int? HabitableMoonIndex,
    IReadOnlyList<SystemMoon> HomeMoons,
    HostGalaxy Galaxy,
    CelestialOrientation Orientation,
    IReadOnlyList<SystemComet> Comets,
    CosmicChronology Chronology)
{
    /// <summary>Aligned with <see cref="WorldFlavour"/> — same fork decides moon vs planet.</summary>
    internal const double MoonChance = 0.4;

    /// <summary>Minimum main-sequence lifetime required for complex surface life.</summary>
    public const double MinStarLifespanGyr = 2.0;

    /// <summary>Minimum escape velocity to retain a thick N₂/O₂ atmosphere (km/s).</summary>
    public const double MinEscapeVelocityKmS = 7.0;

    /// <summary>Surface temperatures that permit liquid water (Kelvin).</summary>
    public const double MinSurfaceTempK = 273.0;
    public const double MaxSurfaceTempK = 343.0;

    /// <summary>Maximum tidal day length before the nightside freezes an atmosphere (Earth days).</summary>
    public const double MaxMoonDayDays = 7.0;

    /// <summary>Earth's bulk iron mass fraction, and the mass fraction locked in its core.</summary>
    public const double EarthBulkIronMassFraction = 0.321;
    public const double EarthCoreMassFraction = 0.325;

    /// <summary>Longest month a giant's regular moons are given, in Earth days.</summary>
    public const double MaxGiantMoonMonthDays = 120.0;

    /// <summary>
    /// Lightest and heaviest a giant's own moon is allowed to be, in Earth masses, and the tighter
    /// ceiling on the innermost one — a body that close in never had much to accrete from.
    /// </summary>
    public const double MinGiantMoonMassEarth = 0.0004;
    public const double MaxInnerGiantMoonMassEarth = 0.012;
    public const double MaxGiantMoonMassEarth = 0.045;

    /// <summary>
    /// Shortest and longest month a planet world's own moons are given, in Earth days. The floor
    /// keeps a moon from skimming the atmosphere on a few-hour orbit; the ceiling keeps it a moon
    /// rather than a captured rock that takes a season to come round. Earth's own is 27.3.
    /// </summary>
    public const double MinHomeMoonMonthDays = 2.0;
    public const double MaxHomeMoonMonthDays = 90.0;

    /// <summary>
    /// How much further out each of a planet's moons has to sit than the one inside it. Bodies this
    /// small are Hill-separated at far less, so this is really about the sky: two moons on all but
    /// the same orbit would rise together every night and never tell themselves apart.
    /// </summary>
    public const double MinHomeMoonOrbitRatio = 1.6;

    /// <summary>Fraction of the world's Hill sphere its moons stay inside to survive the star.</summary>
    public const double HomeMoonHillFraction = 0.45;

    /// <summary>
    /// Lightest and heaviest a moon of a host giant's family is allowed to be, apart from the
    /// habitable one, in Earth masses. The light end is a moonlet like Mimas; the heavy end is
    /// still well short of anything that could hold air.
    /// </summary>
    public const double MinFamilyMoonMassEarth = 0.008;
    public const double MaxFamilyMoonMassEarth = 0.06;

    /// <summary>
    /// How far outside its own Roche limit a moon family's innermost moon stands, at the tightest
    /// and the widest. A family that formed right down against the limit is one picture; a family
    /// that cleared its inner region and starts well out is another, and only the second leaves
    /// its giant room for a ring. Rolled per world, so the margin is an outcome rather than the
    /// number the generator was handed back as a check.
    /// </summary>
    public const double MinMoonFamilyClearance = 1.06;
    public const double MaxMoonFamilyClearance = 1.85;

    /// <summary>How much further out each rung of a host giant's moon family sits than the last.</summary>
    public const double MinMoonFamilyOrbitRatio = 1.18;

    /// <summary>
    /// How far a family's moons wander off their geometric ladder. Without it two families of the
    /// same span keep the same month ratios and so, from the ground, the same nights.
    /// </summary>
    public const double MinMoonFamilyJitter = 0.97;
    public const double MaxMoonFamilyJitter = 1.05;

    /// <summary>
    /// Narrowest band, in planet radii, still worth calling a ring once a host giant's moons have
    /// taken back everything outside their own orbit.
    /// </summary>
    public const double MinHostRingWidthPlanetRadii = 0.15;

    /// <summary>
    /// Lightest and heaviest a planet world's moon is allowed to be, in Earth masses. Earth's is
    /// 0.0123, and it is the outlier of the solar system: nothing else that large circles anything
    /// so small. Masses are drawn across this range in the logarithm, so most worlds get something
    /// well under it and only a few get a moon that fills the sky.
    /// </summary>
    public const double MinHomeMoonMassEarth = 0.0002;
    public const double MaxHomeMoonMassEarth = 0.020;

    /// <summary>
    /// Mutual Hill radii required between neighbouring planets. Packed systems can sit near 5;
    /// 8 leaves room for a Jupiter-mass body without ejecting the habitable world.
    /// </summary>
    public const double MinHillSeparation = 8.0;

    /// <summary>Earth masses in one solar mass — converts planet masses into the Hill formula.</summary>
    internal const double EarthMassesPerSolar = 332_946.0;

    /// <summary>Earth radii in one solar radius, for the size strip.</summary>
    internal const double EarthRadiiPerSolar = 109.2;

    /// <summary>Earth radii in one AU — converts a giant's Hill sphere into moon-orbit units.</summary>
    internal const double EarthRadiiPerAu = 23_455.0;

    /// <summary>Earth's mean bulk density, the unit every body's density is expressed against.</summary>
    internal const double EarthDensityKgM3 = 5514.0;

    public bool IsHabitable => EvaluateChecks().All(check => check.Passed);

    public IReadOnlyList<CosmologyCheck> Checks => EvaluateChecks();

    /// <summary>English label for the spectral class, e.g. "G-type".</summary>
    public string StarClassLabel => StarClass switch
    {
        StarSpectralClass.M => "M-type",
        StarSpectralClass.K => "K-type",
        StarSpectralClass.G => "G-type",
        StarSpectralClass.F => "F-type",
        _ => StarClass.ToString(),
    };

    /// <summary>
    /// Procedurally builds a consistent habitable system from the seed alone.
    /// </summary>
    public static WorldCosmology From(ulong seed)
    {
        HostGalaxy galaxy = HostGalaxy.From(seed);
        CelestialOrientation orientation = CelestialOrientation.From(seed);
        IRng rng = new Pcg32(Hash.Combine(seed, Hash.OfString("world.cosmology")));

        StarSpectralClass starClass = rng.Pick(StarClasses);
        (double minMass, double maxMass) = MassRange(starClass);
        double starMass = rng.NextDouble(minMass, maxMass);

        double luminosity = MassLuminosity(starMass);
        double starRadius = ComputeStarRadiusSolar(starMass);
        double lifespan = StarLifespan(starMass);
        (double innerHz, double outerHz) = HabitableZone(luminosity);

        bool asMoon = rng.Chance(MoonChance);
        WorldKind kind = asMoon ? WorldKind.Moon : WorldKind.Planet;

        double orbitalAu = PickOrbitalDistance(rng, innerHz, outerHz);
        double yearDays = ComputeOrbitalPeriodDays(orbitalAu, starMass);

        // Iron is what the galaxy already promised the crust; here it decides how tightly that
        // crust is packed, and so how small the world is for its mass.
        BodyComposition composition = SampleComposition(rng);

        double worldMass;
        double worldRadius;
        double? giantMass = null;
        IReadOnlyList<SystemMoon> moons = Array.Empty<SystemMoon>();
        IReadOnlyList<SystemMoon> homeMoons = Array.Empty<SystemMoon>();
        int? habitableMoonIndex = null;
        double? moonOrbitEarthRadii = null;
        double? moonDay = null;
        double? rocheEarthRadii = null;

        if (kind == WorldKind.Planet)
        {
            worldMass = EnsureAtmosphereRetention(rng.NextDouble(0.5, 2.0), WorldKind.Planet, composition);
            worldRadius = BodyRadius(worldMass, composition);
        }
        else
        {
            giantMass = rng.NextDouble(100.0, 300.0);
            worldMass = 1.0;
            worldRadius = 1.0;
        }

        double albedo = rng.NextDouble(0.25, 0.35);
        double greenhouse = rng.NextDouble(28.0, 38.0);

        (double eqTemp, double surfTemp, double finalAu, double finalGreenhouse) = BalanceClimate(
            luminosity,
            orbitalAu,
            albedo,
            greenhouse,
            innerHz,
            outerHz);

        orbitalAu = finalAu;
        yearDays = ComputeOrbitalPeriodDays(orbitalAu, starMass);
        eqTemp = ComputeEquilibriumTempK(luminosity, orbitalAu, albedo);
        surfTemp = eqTemp + finalGreenhouse;
        greenhouse = finalGreenhouse;

        if (kind == WorldKind.Moon && giantMass.HasValue)
        {
            moons = PlaceMoonFamily(rng, starMass, orbitalAu, giantMass.Value, composition);
            SystemMoon home = moons.First(moon => moon.Habitable);
            habitableMoonIndex = home.Index;
            worldMass = home.MassEarth;
            worldRadius = home.RadiusEarth;
            moonOrbitEarthRadii = home.OrbitalDistanceEarthRadii;
            moonDay = home.DayLengthDays;
            rocheEarthRadii = ComputeRocheLimitEarthRadii(
                GiantRadiusEarthRadii(giantMass.Value),
                worldMass,
                worldRadius);
        }
        else
        {
            homeMoons = PlaceHomeMoons(rng, starMass, orbitalAu, worldMass, worldRadius);
        }

        double surfaceG = SurfaceGravity(worldMass, worldRadius);
        double escapeKmS = EscapeVelocity(worldMass, worldRadius);
        double meanDensity = worldMass / DetMath.IntPow(worldRadius, 3);

        double habitableMass = kind == WorldKind.Moon ? giantMass ?? worldMass : worldMass;
        double snowLine = SnowLine(luminosity);
        CompanionPlanet? host = kind == WorldKind.Moon && giantMass.HasValue
            ? PlaceHostGiant(rng, starMass, orbitalAu, giantMass.Value, moons)
            : null;
        IReadOnlyList<CompanionPlanet> companions = PlaceCompanions(
            rng,
            starMass,
            snowLine,
            innerHz,
            outerHz,
            orbitalAu,
            habitableMass,
            host);
        IReadOnlyList<SystemComet> comets = PlaceComets(seed, starMass, orbitalAu, companions);
        CosmicChronology chronology = CosmicChronology.From(seed, galaxy, starMass, lifespan);

        return new WorldCosmology(
            starClass,
            kind,
            starMass,
            starRadius,
            luminosity,
            lifespan,
            innerHz,
            outerHz,
            orbitalAu,
            yearDays,
            worldMass,
            worldRadius,
            meanDensity,
            composition.BulkIronMassFraction,
            composition.CoreMassFraction,
            surfaceG,
            escapeKmS,
            albedo,
            greenhouse,
            eqTemp,
            surfTemp,
            giantMass,
            moonOrbitEarthRadii,
            moonDay,
            rocheEarthRadii,
            snowLine,
            companions,
            moons,
            habitableMoonIndex,
            homeMoons,
            galaxy,
            orientation,
            comets,
            chronology);
    }

    private IReadOnlyList<CosmologyCheck> EvaluateChecks()
    {
        List<CosmologyCheck> checks = BuildChecks(
            StarLifespanGyr,
            OrbitalDistanceAu,
            HabitableZoneInnerAu,
            HabitableZoneOuterAu,
            EscapeVelocityKmS,
            SurfaceTempK,
            Kind,
            MoonDayLengthDays,
            MoonOrbitalDistanceEarthRadii,
            RocheLimitEarthRadii,
            StarMassSolar,
            Kind == WorldKind.Moon ? ParentGiantMassEarth ?? WorldMassEarth : WorldMassEarth,
            SnowLineAu,
            Companions);

        checks.Add(new CosmologyCheck(
            "Galactic habitable zone",
            HostGalaxy.IsHabitable(Galaxy.Blueprint, Galaxy.Location),
            Invariant(
                $"R {Galaxy.Location.GalactocentricRadiusKpc:F1} kpc, [Fe/H] {Galaxy.Location.MetallicityFeH:+0.00;-0.00}")));
        checks.Add(new CosmologyCheck(
            "Metals for a crust",
            Galaxy.CanHostIronCore && Galaxy.CanHostOres,
            Invariant(
                $"iron {(Galaxy.CanHostIronCore ? "yes" : "no")}, ores {(Galaxy.CanHostOres ? "yes" : "no")}")));
        return checks;
    }

    /// <summary>
    /// What a rocky body is made of. Sampled rather than derived: the iron a protoplanetary disk
    /// happened to sweep up is an accident of that disk, not something habitability settles — the
    /// galaxy has already ruled out the metal-poor sites where no terrestrial crust forms at all.
    /// </summary>
    /// <param name="BulkIronMassFraction">Iron as a share of the whole body. Earth's is 0.321.</param>
    /// <param name="CoreMassFraction">Share of the mass below the mantle. Earth's is 0.325.</param>
    public readonly record struct BodyComposition(double BulkIronMassFraction, double CoreMassFraction)
    {
        /// <summary>
        /// Mean density against Earth's. An iron-rich body is packed tighter, so it is the smaller
        /// world for the same mass — which raises its surface gravity and its escape velocity.
        /// </summary>
        public double DensityRelativeToEarth =>
            1.0 + (0.85 * ((BulkIronMassFraction - EarthBulkIronMassFraction) / EarthBulkIronMassFraction));
    }

    /// <summary>Iron and core fractions within a fifth of Earth's, the range rocky worlds occupy.</summary>
    internal static BodyComposition SampleComposition(IRng rng)
    {
        double bulkIron = DetMath.Clamp(
            DetSeries.Gaussian(rng, EarthBulkIronMassFraction, 0.022),
            0.20,
            0.42);
        double core = DetMath.Clamp(
            DetSeries.Gaussian(rng, EarthCoreMassFraction, 0.022),
            0.20,
            bulkIron + 0.04);
        return new BodyComposition(bulkIron, core);
    }

    /// <summary>Radius from the mass–radius relation, then shrunk or swollen by how much iron it holds.</summary>
    internal static double BodyRadius(double massEarth, BodyComposition composition) =>
        WorldRadiusFromMass(massEarth) / NthRoot(composition.DensityRelativeToEarth, 3);

    /// <summary>
    /// Grows a body until it can hold onto its air. Escape velocity is measured against the radius
    /// the body will actually have, iron and all — a low-iron world is the larger world for its
    /// mass, and so the one that loses its atmosphere first.
    /// </summary>
    private static double EnsureAtmosphereRetention(
        double massEarth,
        WorldKind kind,
        BodyComposition composition)
    {
        double max = kind == WorldKind.Planet ? 2.0 : 1.0;
        double mass = massEarth;

        for (int i = 0; i < 24 && EscapeVelocity(mass, BodyRadius(mass, composition)) < MinEscapeVelocityKmS; i++)
        {
            mass = DetMath.Clamp(mass * 1.08, massEarth, max);
        }

        return mass;
    }

    private static readonly StarSpectralClass[] StarClasses =
    {
        StarSpectralClass.M,
        StarSpectralClass.K,
        StarSpectralClass.G,
        StarSpectralClass.F,
    };

    /// <summary>Main-sequence mass range (solar masses) for each spectral class.</summary>
    internal static (double Min, double Max) MassRange(StarSpectralClass starClass) => starClass switch
    {
        StarSpectralClass.M => (0.08, 0.45),
        StarSpectralClass.K => (0.45, 0.80),
        StarSpectralClass.G => (0.80, 1.04),
        StarSpectralClass.F => (1.04, 1.40),
        _ => (0.80, 1.04),
    };

    /// <summary>L_* ≈ M_*^3.5 in solar units.</summary>
    internal static double MassLuminosity(double massSolar) =>
        DetMath.IntPow(massSolar, 3) * DetMath.Sqrt(massSolar);

    /// <summary>Main-sequence radius R_* ≈ M_*^0.8, in solar radii.</summary>
    internal static double ComputeStarRadiusSolar(double massSolar) => RationalPow(massSolar, 4, 5);

    /// <summary>T ≈ 10 × (1/M_*)^2.5 billion years.</summary>
    internal static double StarLifespan(double massSolar)
    {
        if (massSolar <= 0.0) return 0.0;
        return 10.0 * DetMath.IntPow(1.0 / massSolar, 2) * DetMath.Sqrt(1.0 / massSolar);
    }

    /// <summary>Inner and outer HZ edges (AU) from stellar luminosity.</summary>
    internal static (double Inner, double Outer) HabitableZone(double luminositySolar)
    {
        double inner = DetMath.Sqrt(luminositySolar / 1.1);
        double outer = DetMath.Sqrt(luminositySolar / 0.53);
        return (inner, outer);
    }

    /// <summary>
    /// Water-ice condensation line, ~2.7 AU around the Sun, scaled with sqrt(L_*).
    /// A gas giant that accretes beyond this line can grow large enough to scatter leftover rock.
    /// </summary>
    internal static double SnowLine(double luminositySolar) => 2.7 * DetMath.Sqrt(luminositySolar);

    /// <summary>
    /// Mutual Hill radius of two planets. Long-term stability wants several of these between orbits.
    /// </summary>
    internal static double MutualHillAu(
        double a1,
        double mass1Earth,
        double a2,
        double mass2Earth,
        double starMassSolar)
    {
        double meanA = (a1 + a2) * 0.5;
        double massSolar = (mass1Earth + mass2Earth) / EarthMassesPerSolar;
        return meanA * NthRoot(massSolar / (3.0 * starMassSolar), 3);
    }

    internal static bool HillSeparated(
        double a1,
        double mass1Earth,
        double a2,
        double mass2Earth,
        double starMassSolar) =>
        Math.Abs(a2 - a1) >= MinHillSeparation * MutualHillAu(a1, mass1Earth, a2, mass2Earth, starMassSolar);

    internal static double ComputeOrbitalPeriodDays(double semiMajorAxisAu, double starMassSolar) =>
        365.25 * DetMath.Sqrt(DetMath.IntPow(semiMajorAxisAu, 3) / starMassSolar);

    internal static double WorldRadiusFromMass(double massEarth) =>
        RationalPow(massEarth, 27, 100);

    internal static double SurfaceGravity(double massEarth, double radiusEarth) =>
        massEarth / DetMath.IntPow(radiusEarth, 2);

    internal static double EscapeVelocity(double massEarth, double radiusEarth) =>
        11.2 * DetMath.Sqrt(massEarth / radiusEarth);

    internal static double GiantRadiusEarthRadii(double massEarth) =>
        2.0 * DetMath.Sqrt(DetMath.Sqrt(massEarth));

    /// <summary>
    /// Roche limit for a moon of a gas giant, in Earth radii — inside it the giant's tide pulls
    /// the moon apart faster than the moon's own gravity can hold it together.
    /// </summary>
    /// <remarks>
    /// The moon enters through its bulk density, not its size: a loosely packed body comes apart
    /// much further out than a dense one. Since <see cref="WorldRadiusFromMass"/> grows a body more
    /// slowly than its mass, a moonlet is the least dense thing a giant makes and has the widest
    /// limit of the family — which is why this has to be asked of the moon that is actually there
    /// rather than of a stand-in for it.
    /// </remarks>
    internal static double ComputeRocheLimitEarthRadii(
        double giantRadiusEarth,
        double moonMassEarth,
        double moonRadiusEarth)
    {
        const double giantDensity = 700.0;
        double moonDensity = EarthDensityKgM3 * moonMassEarth / DetMath.IntPow(moonRadiusEarth, 3);
        return 2.44 * giantRadiusEarth * NthRoot(giantDensity / moonDensity, 3);
    }

    /// <summary>Roche limit for a rocky moon of a rocky world, in radii of that world.</summary>
    public static double RockyRocheLimitEarthRadii(double worldRadiusEarth)
    {
        const double moonDensity = 3340.0;
        return 2.44 * worldRadiusEarth * NthRoot(EarthDensityKgM3 / moonDensity, 3);
    }

    /// <summary>Which orbit about a primary of this mass takes <paramref name="periodDays"/>.</summary>
    internal static double MoonOrbitForPeriodEarthRadii(double primaryMassEarth, double periodDays)
    {
        double primaryMassSolar = primaryMassEarth / EarthMassesPerSolar;
        double periodRatio = periodDays / 365.25;
        double au = NthRoot(primaryMassSolar * periodRatio * periodRatio, 3);
        return au * EarthRadiiPerAu;
    }

    internal static double MoonOrbitalPeriodDays(double giantMassEarth, double moonOrbitEarthRadii)
    {
        double giantMassSolar = giantMassEarth / EarthMassesPerSolar;
        double moonOrbitAu = moonOrbitEarthRadii / EarthRadiiPerAu;
        return ComputeOrbitalPeriodDays(moonOrbitAu, giantMassSolar);
    }

    /// <summary>Hill sphere of the parent giant, in Earth radii — moons must sit well inside it.</summary>
    internal static double GiantHillSphereEarthRadii(
        double giantAu,
        double giantMassEarth,
        double starMassSolar)
    {
        double massRatio = (giantMassEarth / EarthMassesPerSolar) / (3.0 * starMassSolar);
        return giantAu * NthRoot(massRatio, 3) * EarthRadiiPerAu;
    }

    internal static double ComputeEquilibriumTempK(double luminositySolar, double orbitalAu, double albedo)
    {
        double starTerm = DetMath.Sqrt(DetMath.Sqrt(luminositySolar / DetMath.IntPow(orbitalAu, 2)));
        double albedoTerm = DetMath.Sqrt(DetMath.Sqrt(1.0 - albedo));
        return 278.0 * starTerm * albedoTerm;
    }

    internal static double PickOrbitalDistance(IRng rng, double innerHz, double outerHz)
    {
        double span = outerHz - innerHz;
        double center = innerHz + (0.35 * span) + (rng.NextDouble() * 0.30 * span);
        return DetMath.Clamp(center, innerHz * 1.02, outerHz * 0.98);
    }

    /// <summary>
    /// The moons of the giant a moon world orbits, the habitable one among them.
    /// </summary>
    /// <remarks>
    /// <para>The bodies are rolled before the ladder they sit on, because a moon's Roche limit is a
    /// question about that moon's own density and cannot be answered by a stand-in. Only the count
    /// is settled first, and against the widest limit any moon of this giant could have, so the
    /// rungs are known to fit whatever is then placed on them.</para>
    ///
    /// <para>How far outside that limit the family begins is rolled rather than fixed. Most
    /// families formed down against the limit, but some cleared their inner region and start well
    /// out — and those are the giants that still have room for a ring, which is the one thing a
    /// moon world's chroniclers would have had to explain.</para>
    ///
    /// <para>Each rung is then jittered off the geometric ladder the way a giant's own family is.
    /// The month ratios between a family's moons are what its calendar is built from, and without
    /// jitter two families of the same span keep the same ratios and so the same nights.</para>
    /// </remarks>
    private static IReadOnlyList<SystemMoon> PlaceMoonFamily(
        IRng rng,
        double starMassSolar,
        double giantAu,
        double giantMassEarth,
        BodyComposition composition)
    {
        double giantRadius = GiantRadiusEarthRadii(giantMassEarth);
        double hill = GiantHillSphereEarthRadii(giantAu, giantMassEarth, starMassSolar);
        double dayLimit = MaxHabitableMoonOrbitEarthRadii(giantMassEarth);
        double outer = hill * 0.36;
        if (dayLimit < outer) outer = dayLimit;

        // The widest Roche limit this giant can hand out, which belongs to the lightest moonlet it
        // can make. Every moon of the family clears it, so a ladder that fits above it fits.
        double widestRoche = ComputeRocheLimitEarthRadii(
            giantRadius, MinFamilyMoonMassEarth, WorldRadiusFromMass(MinFamilyMoonMassEarth));
        double floor = widestRoche * MinMoonFamilyClearance;
        if (outer < floor) outer = floor;

        int count = 1;
        if (outer > floor * MinMoonFamilyOrbitRatio)
        {
            double span = outer / floor;
            for (int n = 2; n <= 8; n++)
            {
                if (NthRoot(span, n - 1) < MinMoonFamilyOrbitRatio) break;
                count = n;
            }

            count = rng.NextInt(1, count + 1);
        }

        int home = rng.NextInt(count);
        var masses = new double[count];
        var radii = new double[count];
        for (int i = 0; i < count; i++)
        {
            bool habitable = i == home;
            masses[i] = habitable
                ? EnsureAtmosphereRetention(rng.NextDouble(0.12, 1.0), WorldKind.Moon, composition)
                : rng.NextDouble(MinFamilyMoonMassEarth, MaxFamilyMoonMassEarth);
            radii[i] = habitable
                ? BodyRadius(masses[i], composition)
                : WorldRadiusFromMass(masses[i]);
        }

        // The top rung is set back far enough that its own jitter cannot carry it past the day
        // limit, and the inner edge back far enough that the whole ladder still fits above it.
        double top = outer / MaxMoonFamilyJitter;
        if (top < floor) top = floor;
        double widestInner = count == 1
            ? top
            : top / DetMath.IntPow(MinMoonFamilyOrbitRatio, count - 1);
        if (widestInner < floor) widestInner = floor;

        double clearance = rng.NextDouble(MinMoonFamilyClearance, MaxMoonFamilyClearance);
        double innerRoche = ComputeRocheLimitEarthRadii(giantRadius, masses[0], radii[0]);
        double inner = DetMath.Clamp(innerRoche * clearance, floor, widestInner);
        double factor = count == 1 ? 1.0 : NthRoot(top / inner, count - 1);

        var moons = new List<SystemMoon>(count);
        for (int i = 0; i < count; i++)
        {
            double orbit = inner
                           * DetMath.IntPow(factor, i)
                           * rng.NextDouble(MinMoonFamilyJitter, MaxMoonFamilyJitter);

            // The ladder is laid out above the family's shared floor, but the jitter is not, so the
            // moon's own limit is asserted here rather than assumed.
            double ownFloor = ComputeRocheLimitEarthRadii(giantRadius, masses[i], radii[i])
                              * MinMoonFamilyClearance;
            if (orbit < ownFloor) orbit = ownFloor;
            if (orbit > outer) orbit = outer;

            moons.Add(new SystemMoon(
                Index: i + 1,
                OrbitalDistanceEarthRadii: orbit,
                MassEarth: masses[i],
                RadiusEarth: radii[i],
                DayLengthDays: MoonOrbitalPeriodDays(giantMassEarth, orbit),
                Habitable: i == home));
        }

        return moons;
    }

    /// <summary>
    /// Farthest moon orbit whose tidally locked day is still under
    /// <see cref="MaxMoonDayDays"/>. Every satellite of the parent must sit inside this,
    /// not only the habitable one — otherwise "the 8th moon" is a frozen nightside.
    /// </summary>
    internal static double MaxHabitableMoonOrbitEarthRadii(double giantMassEarth)
    {
        double giantMassSolar = giantMassEarth / EarthMassesPerSolar;
        double periodRatio = MaxMoonDayDays / 365.25;
        double au = NthRoot(giantMassSolar * periodRatio * periodRatio, 3);
        return au * EarthRadiiPerAu * 0.995;
    }

    internal static (double EqTemp, double SurfTemp, double OrbitalAu, double Greenhouse) BalanceClimate(
        double luminosity,
        double orbitalAu,
        double albedo,
        double greenhouse,
        double innerHz,
        double outerHz,
        double coldest = MinSurfaceTempK,
        double hottest = MaxSurfaceTempK)
    {
        double au = orbitalAu;
        double gh = greenhouse;

        for (int pass = 0; pass < 16; pass++)
        {
            double eq = ComputeEquilibriumTempK(luminosity, au, albedo);
            double surf = eq + gh;

            if (surf >= coldest && surf <= hottest)
            {
                return (eq, surf, au, gh);
            }

            if (surf < coldest)
            {
                gh += 4.0;
                if (gh > 55.0 && au > innerHz * 1.01)
                {
                    au *= 0.96;
                    gh = greenhouse;
                }
            }
            else
            {
                gh -= 4.0;
                if (gh < 10.0 && au < outerHz * 0.99)
                {
                    au *= 1.04;
                    gh = greenhouse;
                }
            }

            au = DetMath.Clamp(au, innerHz * 1.01, outerHz * 0.99);
            gh = DetMath.Clamp(gh, 8.0, 60.0);
        }

        double finalEq = ComputeEquilibriumTempK(luminosity, au, albedo);
        return (finalEq, finalEq + gh, au, gh);
    }

    /// <summary>
    /// Fills out the rest of the system: a few rocky worlds inside the liquid-water belt, the
    /// shepherd giant past the snow line, and whatever else the disk had material left for — a
    /// second gas giant trailing the shepherd, and one or two ice giants beyond both. On a moon
    /// world the host giant is handed in already built and stands at the head of the list.
    /// </summary>
    /// <remarks>
    /// Every body is checked for mutual Hill separation against the ones already placed, so the
    /// system is one that survives rather than one that scatters itself in a few million years.
    /// Giants also get a face and a moon family here, because a giant is the one companion anyone
    /// on the ground will actually look at, and the one a chronicler will write down.
    /// </remarks>
    internal static IReadOnlyList<CompanionPlanet> PlaceCompanions(
        IRng rng,
        double starMassSolar,
        double snowLineAu,
        double innerHz,
        double outerHz,
        double habitableAu,
        double habitableMassEarth,
        CompanionPlanet? host,
        Func<double, double>? rocheOf = null)
    {
        var placed = new List<CompanionPlanet>(7);

        // The host giant is not rolled here — it is the world's own primary, already fixed by the
        // habitable orbit — but it is placed first so everything after it has to clear it.
        if (host is not null) placed.Add(host);

        int innerCount = rng.NextDouble() switch
        {
            < 0.18 => 0,
            < 0.55 => 1,
            < 0.85 => 2,
            _ => 3,
        };

        for (int i = 0; i < innerCount; i++)
        {
            double innerAu = rng.NextDouble(innerHz * 0.28, innerHz * 0.88);
            double innerMass = rng.NextDouble(0.05, 1.40);
            if (innerAu <= 0.03
                || !HillSeparated(innerAu, innerMass, habitableAu, habitableMassEarth, starMassSolar)
                || !SeparatedFromAll(placed, innerAu, innerMass, starMassSolar))
            {
                continue;
            }

            placed.Add(new CompanionPlanet(
                CompanionRole.InnerRocky,
                innerAu,
                innerMass,
                WorldRadiusFromMass(innerMass),
                ComputeOrbitalPeriodDays(innerAu, starMassSolar)));
        }

        CompanionPlanet shepherd = PlaceShepherd(
            rng, starMassSolar, snowLineAu, outerHz, habitableAu, habitableMassEarth);
        placed.Add(WithGiantDetail(rng, shepherd, starMassSolar, rocheOf));

        CompanionPlanet outermost = shepherd;
        if (rng.Chance(0.45))
        {
            double au = outermost.SemiMajorAxisAu * rng.NextDouble(1.55, 2.30);
            double mass = rng.NextDouble(45.0, 260.0);
            if (SeparatedFromAll(placed, au, mass, starMassSolar))
            {
                var second = new CompanionPlanet(
                    CompanionRole.OuterGasGiant,
                    au,
                    mass,
                    GiantRadiusEarthRadii(mass),
                    ComputeOrbitalPeriodDays(au, starMassSolar));
                placed.Add(WithGiantDetail(rng, second, starMassSolar, rocheOf));
                outermost = second;
            }
        }

        int iceCount = rng.NextDouble() switch
        {
            < 0.35 => 0,
            < 0.80 => 1,
            _ => 2,
        };

        for (int i = 0; i < iceCount; i++)
        {
            double au = outermost.SemiMajorAxisAu * rng.NextDouble(1.60, 2.45);
            double mass = rng.NextDouble(11.0, 24.0);
            if (!SeparatedFromAll(placed, au, mass, starMassSolar)) continue;

            var ice = new CompanionPlanet(
                CompanionRole.OuterIceGiant,
                au,
                mass,
                IceGiantRadius(mass),
                ComputeOrbitalPeriodDays(au, starMassSolar));
            placed.Add(WithGiantDetail(rng, ice, starMassSolar, rocheOf));
            outermost = ice;
        }

        placed.Sort((a, b) => a.SemiMajorAxisAu.CompareTo(b.SemiMajorAxisAu));
        return placed;
    }

    private static bool SeparatedFromAll(
        List<CompanionPlanet> placed,
        double au,
        double massEarth,
        double starMassSolar)
    {
        foreach (CompanionPlanet body in placed)
        {
            if (!HillSeparated(body.SemiMajorAxisAu, body.MassEarth, au, massEarth, starMassSolar))
            {
                return false;
            }
        }

        return true;
    }

    /// <summary>Gives a giant its face and its moons; rocky companions are returned untouched.</summary>
    private static CompanionPlanet WithGiantDetail(
        IRng rng,
        CompanionPlanet giant,
        double starMassSolar,
        Func<double, double>? rocheOf)
    {
        if (!giant.IsGiant) return giant;

        GiantAppearance appearance = GiantAppearances.Sample(rng, giant.Role, giant.MassEarth);
        IReadOnlyList<SystemMoon> moons = PlaceGiantMoons(rng, starMassSolar, giant, appearance, rocheOf);
        return giant with { Appearance = appearance, Moons = moons };
    }

    /// <summary>
    /// The giant a moon world orbits, as a body rather than as a mass. It stands at the habitable
    /// orbit, carries the moon family that was already rolled — the history world among them — and
    /// gets the same face every other giant gets, because it is the one body its people cannot
    /// help looking at.
    /// </summary>
    /// <remarks>
    /// Its family is not re-rolled here: the moons exist first, since the habitable one is what
    /// the whole climate balance was solved for. That inverts the usual order — everywhere else
    /// the moons are pushed outside the ring — so here the ring is the thing that gives way. It is
    /// cut back to the innermost moon's orbit, which is what that moon would have done to it, and
    /// dropped outright when nothing wide enough is left. A family that starts at the Roche limit,
    /// as most do, leaves no room at all, and those giants go ringless.
    /// </remarks>
    private static CompanionPlanet PlaceHostGiant(
        IRng rng,
        double starMassSolar,
        double habitableAu,
        double giantMassEarth,
        IReadOnlyList<SystemMoon> family)
    {
        double radius = GiantRadiusEarthRadii(giantMassEarth);
        GiantAppearance appearance = GiantAppearances.Sample(
            rng, CompanionRole.HostGiant, giantMassEarth);

        if (appearance.Ring is { } ring && family.Count > 0)
        {
            double innermost = family[0].OrbitalDistanceEarthRadii;
            foreach (SystemMoon moon in family)
            {
                if (moon.OrbitalDistanceEarthRadii < innermost)
                {
                    innermost = moon.OrbitalDistanceEarthRadii;
                }
            }

            double edge = innermost / radius / 1.08;
            if (ring.OuterRadiusPlanetRadii > edge)
            {
                appearance = appearance with
                {
                    Ring = edge - ring.InnerRadiusPlanetRadii >= MinHostRingWidthPlanetRadii
                        ? ring with
                        {
                            OuterRadiusPlanetRadii = edge,
                            DivisionRadiusPlanetRadii =
                                ring.DivisionRadiusPlanetRadii < edge ? ring.DivisionRadiusPlanetRadii : 0.0,
                        }
                        : null,
                };
            }
        }

        return new CompanionPlanet(
            CompanionRole.HostGiant,
            habitableAu,
            giantMassEarth,
            radius,
            ComputeOrbitalPeriodDays(habitableAu, starMassSolar),
            appearance,
            family);
    }

    /// <summary>
    /// A giant's moons, spaced geometrically from just outside the Roche limit — and outside any
    /// ring, since ring debris is what never managed to become a moon — out to a fraction of the
    /// Hill sphere, beyond which the star strips them away.
    /// </summary>
    private static IReadOnlyList<SystemMoon> PlaceGiantMoons(
        IRng rng,
        double starMassSolar,
        CompanionPlanet giant,
        GiantAppearance appearance,
        Func<double, double>? rocheOf)
    {
        int count = giant.MassEarth switch
        {
            >= 150.0 => rng.NextInt(2, 6),
            >= 40.0 => rng.NextInt(1, 5),
            _ => rng.NextInt(0, 4),
        };

        if (count <= 0) return Array.Empty<SystemMoon>();

        double giantRadius = giant.RadiusEarth;

        // The widest Roche limit this giant can hand out, which belongs to the lightest moonlet it
        // can make: a body that small is the least dense thing here, and so comes apart furthest
        // out. Placing the family above it puts every moon outside its own limit.
        double roche = rocheOf?.Invoke(giantRadius) ?? ComputeRocheLimitEarthRadii(
            giantRadius, MinGiantMoonMassEarth, WorldRadiusFromMass(MinGiantMoonMassEarth));
        double ringEdge = appearance.Ring is { } ring ? ring.OuterRadiusPlanetRadii * giantRadius : 0.0;
        double inner = Math.Max(roche * 1.15, ringEdge * 1.08);
        double hill = GiantHillSphereEarthRadii(giant.SemiMajorAxisAu, giant.MassEarth, starMassSolar);

        // Regular moons keep short months; anything out near the Hill radius is a captured body on
        // a years-long orbit, which is not the family this draws.
        double monthLimit = MoonOrbitForPeriodEarthRadii(giant.MassEarth, MaxGiantMoonMonthDays);
        double outer = Math.Max(Math.Min(hill * 0.35, monthLimit), inner * 1.6);
        double factor = count == 1 ? 1.0 : NthRoot(outer / inner, count - 1);

        var moons = new List<SystemMoon>(count);
        for (int i = 0; i < count; i++)
        {
            double orbit = inner * DetMath.IntPow(factor, i) * rng.NextDouble(0.96, 1.06);
            double mass = rng.NextDouble(
                MinGiantMoonMassEarth, i == 0 ? MaxInnerGiantMoonMassEarth : MaxGiantMoonMassEarth);
            moons.Add(new SystemMoon(
                Index: i + 1,
                OrbitalDistanceEarthRadii: orbit,
                MassEarth: mass,
                RadiusEarth: WorldRadiusFromMass(mass),
                DayLengthDays: MoonOrbitalPeriodDays(giant.MassEarth, orbit),
                Habitable: false));
        }

        return moons;
    }

    /// <summary>
    /// The moons of a planet world: the bodies that actually cross that world's night sky, and so
    /// the ones a calendar can be hung on.
    /// </summary>
    /// <remarks>
    /// <para>A rocky world's moons are the one near thing its sky has, so a world without them is a
    /// world whose nights are only stars — which happens, and is rolled here rather than papered
    /// over.</para>
    ///
    /// <para>A moon is drawn as a month rather than as an orbit, because a month is what the ground
    /// sees: how long the thing takes to come back round to full. Months run from
    /// <see cref="MinHomeMoonMonthDays"/> — already well outside the Roche limit, and short enough
    /// that the moon tears across the sky — out to <see cref="MaxHomeMoonMonthDays"/> or whatever
    /// <see cref="HomeMoonHillFraction"/> of the world's Hill sphere allows, past which the star
    /// strips the moon away. They are drawn evenly in the logarithm, which keeps the close,
    /// sky-filling ones the minority they should be, and kept <see cref="MinHomeMoonOrbitRatio"/>
    /// apart in orbit so two moons do not run the same track night after night.</para>
    ///
    /// <para>Masses are lunar and below, and also drawn in the logarithm: Earth's moon is the
    /// largest in the solar system for the world it circles by a wide margin, so a typical world
    /// gets something smaller and only a few get one that fills the sky.</para>
    /// </remarks>
    internal static IReadOnlyList<SystemMoon> PlaceHomeMoons(
        IRng rng,
        double starMassSolar,
        double worldAu,
        double worldMassEarth,
        double worldRadiusEarth)
    {
        int count = rng.NextDouble() switch
        {
            < 0.16 => 0,
            < 0.68 => 1,
            < 0.92 => 2,
            _ => 3,
        };

        if (count == 0) return Array.Empty<SystemMoon>();

        double shortestMonth = MinHomeMoonMonthDays;
        double longestMonth = MaxHomeMoonMonthDays;
        double strippedOrbit =
            GiantHillSphereEarthRadii(worldAu, worldMassEarth, starMassSolar) * HomeMoonHillFraction;
        double monthAtHillEdge = MoonOrbitalPeriodDays(worldMassEarth, strippedOrbit);
        if (monthAtHillEdge < longestMonth)
        {
            longestMonth = Math.Max(shortestMonth, monthAtHillEdge);
        }

        double rocheFloor = RockyRocheLimitEarthRadii(worldRadiusEarth) * 1.5;
        var orbits = new List<double>(count);
        for (int attempt = 0; attempt < 32 && orbits.Count < count; attempt++)
        {
            double month = shortestMonth * DetSeries.Pow(longestMonth / shortestMonth, rng.NextDouble());
            double orbit = MoonOrbitForPeriodEarthRadii(worldMassEarth, month);
            if (orbit <= rocheFloor) continue;

            bool separated = true;
            foreach (double other in orbits)
            {
                if (Math.Max(orbit, other) / Math.Min(orbit, other) < MinHomeMoonOrbitRatio)
                {
                    separated = false;
                    break;
                }
            }

            if (separated) orbits.Add(orbit);
        }

        orbits.Sort();
        var moons = new List<SystemMoon>(orbits.Count);
        for (int i = 0; i < orbits.Count; i++)
        {
            double mass = DetSeries.LogUniform(rng, MinHomeMoonMassEarth, MaxHomeMoonMassEarth);
            moons.Add(new SystemMoon(
                Index: i + 1,
                OrbitalDistanceEarthRadii: orbits[i],
                MassEarth: mass,
                RadiusEarth: WorldRadiusFromMass(mass),
                DayLengthDays: MoonOrbitalPeriodDays(worldMassEarth, orbits[i]),
                Habitable: false));
        }

        return moons;
    }

    private static CompanionPlanet PlaceShepherd(
        IRng rng,
        double starMassSolar,
        double snowLineAu,
        double outerHz,
        double habitableAu,
        double habitableMassEarth)
    {
        // Beyond the snow line so ice can feed runaway accretion; outside the HZ so it is not
        // a second habitable-zone occupant; and at least ~1.8× the habitable orbit so a
        // Jupiter-mass Hill sphere cannot chew the world's path.
        double minAu = snowLineAu * 1.15;
        if (outerHz * 1.25 > minAu) minAu = outerHz * 1.25;
        if (habitableAu * 1.8 > minAu) minAu = habitableAu * 1.8;

        double maxAu = snowLineAu * 2.4;
        if (maxAu < minAu * 1.15) maxAu = minAu * 1.35;

        double au = rng.NextDouble(minAu, maxAu);
        double mass = rng.NextDouble(120.0, 320.0);

        for (int i = 0; i < 20
            && !HillSeparated(habitableAu, habitableMassEarth, au, mass, starMassSolar);
            i++)
        {
            au *= 1.08;
        }

        return new CompanionPlanet(
            CompanionRole.ShepherdGiant,
            au,
            mass,
            GiantRadiusEarthRadii(mass),
            ComputeOrbitalPeriodDays(au, starMassSolar));
    }

    /// <summary>
    /// Notable comets on their own stream, so adding a tail cannot reshuffle the planets.
    /// A few Jupiter-family paths hug the shepherd; the rest are Halley-type or long-period.
    /// </summary>
    /// <remarks>
    /// <para><b>Every distance here is in home orbits, not in AU.</b> The ranges are Sol's, and
    /// Sol's numbers are only meaningful because Earth sits at 1 AU: a Halley-type aphelion of 35
    /// means "thirty-five times as far out as the people watching it". Written as raw AU they quietly
    /// assume a Sun, and the assumption fails hardest exactly where this model is most interesting.
    /// An M dwarf puts its habitable world at a fifteenth of an AU, so a comet drawn at a literal 35
    /// AU is five hundred home orbits out, and its period — which goes as the ratio to the power of
    /// three halves — lands in the tens of thousands of local years. Nobody sees such a comet twice,
    /// no interval is ever derived, and every claim in the world is stuck in the mythic register
    /// because the measured branch is unreachable. Seed 3621031620 is the case: four comets, shortest
    /// period 1,913 local years, two apparitions in two millennia.</para>
    ///
    /// <para>The shepherd branch was always right, because the shepherd's own distance already scales
    /// with the star. These two make the other branches agree with it.</para>
    /// </remarks>
    private static IReadOnlyList<SystemComet> PlaceComets(
        ulong seed,
        double starMassSolar,
        double orbitalAu,
        IReadOnlyList<CompanionPlanet> companions)
    {
        IRng rng = new Pcg32(Hash.Combine(seed, Hash.OfString("world.cosmology.comets")));
        double shepherdAu = 5.2 * orbitalAu;
        foreach (CompanionPlanet body in companions)
        {
            if (body.Role == CompanionRole.ShepherdGiant)
            {
                shepherdAu = body.SemiMajorAxisAu;
                break;
            }
        }

        int count = rng.NextInt(2, 6);
        var comets = new List<SystemComet>(count);
        for (int i = 0; i < count; i++)
        {
            double perihelionAu;
            double aphelionAu;
            double roll = rng.NextDouble();
            if (roll < 0.50)
            {
                perihelionAu = orbitalAu * rng.NextDouble(0.40, 1.80);
                aphelionAu = shepherdAu * rng.NextDouble(0.85, 1.45);
            }
            else if (roll < 0.80)
            {
                perihelionAu = orbitalAu * rng.NextDouble(0.30, 1.20);
                aphelionAu = orbitalAu * rng.NextDouble(12.0, 38.0);
            }
            else
            {
                perihelionAu = orbitalAu * rng.NextDouble(0.25, 2.40);
                aphelionAu = orbitalAu * rng.NextDouble(45.0, 180.0);
            }

            if (aphelionAu < perihelionAu + (0.4 * orbitalAu))
            {
                aphelionAu = perihelionAu + (0.4 * orbitalAu);
            }

            double semiMajor = 0.5 * (perihelionAu + aphelionAu);
            double eccentricity = (aphelionAu - perihelionAu) / (aphelionAu + perihelionAu);
            double nucleusKm = rng.NextDouble(1.2, 14.0);
            comets.Add(new SystemComet(
                Index: i + 1,
                perihelionAu,
                aphelionAu,
                eccentricity,
                InclinationDeg: rng.NextDouble(4.0, 162.0),
                ArgumentOfPeriapsisRad: rng.NextDouble(0.0, 2.0 * Math.PI),
                OrbitalPeriodDays: ComputeOrbitalPeriodDays(semiMajor, starMassSolar),
                NucleusRadiusKm: nucleusKm,
                MassEarth: CometMassEarth(nucleusKm)));
        }

        return comets;
    }

    /// <summary>Ice-rich nucleus at 600 kg/m³, in Earth masses.</summary>
    internal static double CometMassEarth(double nucleusRadiusKm)
    {
        const double densityKgM3 = 600.0;
        const double earthKg = 5.972e24;
        double radiusM = nucleusRadiusKm * 1000.0;
        double volume = (4.0 / 3.0) * Math.PI * radiusM * radiusM * radiusM;
        return volume * densityKgM3 / earthKg;
    }

    internal static double IceGiantRadius(double massEarth) =>
        3.2 * DetMath.Sqrt(DetMath.Sqrt(massEarth / 17.0));

    private static List<CosmologyCheck> BuildChecks(
        double lifespan,
        double orbitalAu,
        double innerHz,
        double outerHz,
        double escapeKmS,
        double surfTemp,
        WorldKind kind,
        double? moonDay,
        double? moonOrbit,
        double? roche,
        double starMassSolar,
        double habitableMassEarth,
        double snowLineAu,
        IReadOnlyList<CompanionPlanet> companions)
    {
        var checks = new List<CosmologyCheck>(8);

        checks.Add(new CosmologyCheck(
            "Star lifespan",
            lifespan >= MinStarLifespanGyr,
            Invariant($"{lifespan:F1} Gyr (need ≥ {MinStarLifespanGyr:F0} Gyr)")));

        bool inHz = orbitalAu >= innerHz && orbitalAu <= outerHz;
        checks.Add(new CosmologyCheck(
            "Habitable zone",
            inHz,
            Invariant($"{orbitalAu:F2} AU (HZ {innerHz:F2}–{outerHz:F2} AU)")));

        checks.Add(new CosmologyCheck(
            "Atmosphere retention",
            escapeKmS >= MinEscapeVelocityKmS,
            Invariant($"{escapeKmS:F1} km/s escape (need ≥ {MinEscapeVelocityKmS:F1} km/s)")));

        bool tempOk = surfTemp >= MinSurfaceTempK && surfTemp <= MaxSurfaceTempK;
        checks.Add(new CosmologyCheck(
            "Surface temperature",
            tempOk,
            Invariant($"{surfTemp - 273.15:F0} °C ({surfTemp:F0} K)")));

        if (kind == WorldKind.Moon)
        {
            bool rocheOk = moonOrbit.HasValue && roche.HasValue && moonOrbit.Value > roche.Value;
            checks.Add(new CosmologyCheck(
                "Roche limit",
                rocheOk,
                rocheOk
                    ? Invariant($"Moon at {moonOrbit!.Value:F0} R⊕, limit {roche!.Value:F0} R⊕")
                    : "Moon orbit inside Roche limit"));

            bool dayOk = moonDay.HasValue && moonDay.Value <= MaxMoonDayDays;
            checks.Add(new CosmologyCheck(
                "Tidal day length",
                dayOk,
                moonDay.HasValue
                    ? Invariant($"{moonDay.Value:F1} Earth days (max {MaxMoonDayDays:F0})")
                    : "Unknown"));
        }

        CompanionPlanet? shepherd = null;
        foreach (CompanionPlanet body in companions)
        {
            if (body.Role == CompanionRole.ShepherdGiant)
            {
                shepherd = body;
                break;
            }
        }

        bool hasShepherd = shepherd is not null;
        bool beyondSnow = hasShepherd && shepherd!.SemiMajorAxisAu > snowLineAu;
        bool hillOk = hasShepherd
            && HillSeparated(
                orbitalAu,
                habitableMassEarth,
                shepherd!.SemiMajorAxisAu,
                shepherd.MassEarth,
                starMassSolar);

        checks.Add(new CosmologyCheck(
            "Shepherd giant",
            hasShepherd && beyondSnow && hillOk,
            hasShepherd
                ? Invariant(
                    $"{shepherd!.MassEarth:F0} M⊕ at {shepherd.SemiMajorAxisAu:F2} AU (snow line {snowLineAu:F2} AU)")
                : "No outer giant to scatter leftover planetesimals"));

        return checks;
    }

    private static string Invariant(FormattableString value) =>
        value.ToString(CultureInfo.InvariantCulture);

    /// <summary>value^(num/den) using only sqrt and integer powers — safe on decision paths.</summary>
    private static double RationalPow(double value, int num, int den)
    {
        if (value <= 0.0) return 0.0;
        if (num == 0) return 1.0;

        double magnitude = num > 0
            ? DetMath.IntPow(value, num)
            : 1.0 / DetMath.IntPow(value, -num);

        return NthRoot(magnitude, den);
    }

    internal static double NthRoot(double value, int n)
    {
        if (n <= 1) return value;
        if (value <= 0.0) return 0.0;
        if (n == 2) return DetMath.Sqrt(value);
        if (n == 4) return DetMath.Sqrt(DetMath.Sqrt(value));

        double low = 0.0;
        double high = value < 1.0 ? 1.0 : value;

        for (int i = 0; i < 64; i++)
        {
            double mid = (low + high) * 0.5;
            if (DetMath.IntPow(mid, n) < value) low = mid;
            else high = mid;
        }

        return (low + high) * 0.5;
    }
}
