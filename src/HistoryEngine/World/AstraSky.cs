// Adapted from Astra Extera (https://github.com/lalmei/astra_extera): GalaxyGenerator.cs,
// EarthAnalog.cs, LocalSystem.cs and LocalSystemSky.cs under src/AstraExtera/Galaxy.
// Copyright (C) 2026 Leandro G. Almeida. Licensed under the GNU AGPL, version 3 only.

using HistoryEngine.Core;

namespace HistoryEngine.World;

/// <summary>
/// The sky Astra Extera gives a Vintage Story save, rebuilt from that save's seed.
/// </summary>
/// <remarks>
/// <para>Astra Extera took its physics from <see cref="WorldCosmology"/> and rolls it differently:
/// another generator, one stream where this engine uses three, a world held close to Earth, and
/// whole systems thrown away until one passes. The same number therefore names two unrelated skies.
/// This class replays Astra's draws in Astra's order, so that a history can happen under the sky the
/// game shows.</para>
///
/// <para><b>Agreement is to rounding, not to the bit.</b> Astra uses <c>Math.Exp</c> and its
/// relations, which this engine may not; the reproducible series used here differ from them in the
/// last few digits.</para>
///
/// <para>Written against Astra Extera's placement schema 7. If the mod changes what it draws, a new
/// save will no longer match until this does too.</para>
/// </remarks>
public static class AstraSky
{
    /// <summary>The placement schema of Astra Extera these draws were taken from.</summary>
    public const int PlacementSchema = 7;

    private const double MoonChance = 0.28;
    private const double MinSurfaceTempK = 275.0;
    private const double MaxSurfaceTempK = 300.0;
    private const double MinPlanetYearDays = 40.0;
    private const double MinMoonDayDays = 0.40;
    private const int MaxAttempts = 64;

    private static readonly StarSpectralClass[] PlanetHosts =
    {
        StarSpectralClass.K, StarSpectralClass.G, StarSpectralClass.F,
    };

    private static readonly StarSpectralClass[] MoonHosts =
    {
        StarSpectralClass.M, StarSpectralClass.K, StarSpectralClass.G, StarSpectralClass.F,
    };

    public static WorldCosmology From(long seed)
    {
        bool elliptical = SplitMixRng.Stream(seed, 0xE11A).Chance(HostGalaxy.EllipticalChance);
        SplitMixRng rng = SplitMixRng.Stream(seed, elliptical ? 0xE11BUL : 0xA57AUL);

        HostGalaxy galaxy = HostGalaxy.Sample(rng, elliptical);
        WorldKind kind = rng.Chance(MoonChance) ? WorldKind.Moon : WorldKind.Planet;
        Bulk bulk = SampleBulk(rng);

        LocalSystem? system = null;
        for (int attempt = 0; attempt < MaxAttempts && system is null; attempt++)
        {
            system = TrySample(rng, kind, bulk);
        }

        if (system is null)
        {
            // Astra falls back on the Solar System here, moon world or not.
            system = Fallback();
            kind = WorldKind.Planet;
        }

        CelestialOrientation orientation = CelestialOrientation.Sample(rng);
        return Assemble(seed, galaxy, kind, bulk, system, orientation);
    }

    // -----------------------------------------------------------------------
    // The world
    // -----------------------------------------------------------------------

    private sealed record Bulk(double Radius, double Mass, double Density, double Gravity, double Iron, double Core);

    /// <summary>Size and iron, redrawn until the ground would feel like Earth's.</summary>
    private static Bulk SampleBulk(SplitMixRng rng)
    {
        const double earthIron = WorldCosmology.EarthBulkIronMassFraction;
        const double earthCore = WorldCosmology.EarthCoreMassFraction;

        for (int attempt = 0; attempt < MaxAttempts; attempt++)
        {
            double iron = DetSeries.Gaussian(rng, earthIron, 0.012);
            double core = DetSeries.Gaussian(rng, earthCore, 0.012);
            double radius = DetSeries.Gaussian(rng, 1.0, 0.025);
            double density = 1.0 + (0.85 * ((iron - earthIron) / earthIron));
            double mass = density * radius * radius * radius;
            double gravity = mass / (radius * radius);

            if (radius is >= 0.90 and <= 1.10
                && gravity is >= 0.90 and <= 1.10
                && iron is >= 0.28 and <= 0.36
                && core is >= 0.28 and <= 0.36
                && core <= iron + 0.04)
            {
                return new Bulk(radius, mass, density, gravity, iron, core);
            }
        }

        return new Bulk(1.0, 1.0, 1.0, 1.0, earthIron, earthCore);
    }

    // -----------------------------------------------------------------------
    // The local system
    // -----------------------------------------------------------------------

    private sealed record LocalSystem(
        StarSpectralClass StarClass,
        double StarMass,
        double OrbitalAu,
        double Albedo,
        double Greenhouse,
        double EquilibriumTempK,
        double SurfaceTempK,
        double? GiantMass,
        GiantAppearance? GiantAppearance,
        IReadOnlyList<SystemMoon> Moons,
        IReadOnlyList<SystemMoon> HomeMoons,
        IReadOnlyList<CompanionPlanet> Companions);

    private static LocalSystem? TrySample(SplitMixRng rng, WorldKind kind, Bulk bulk)
    {
        bool asMoon = kind == WorldKind.Moon;
        StarSpectralClass starClass = rng.Pick(asMoon ? MoonHosts : PlanetHosts);
        (double minMass, double maxMass) = WorldCosmology.MassRange(starClass);
        double starMass = rng.NextDouble(minMass, maxMass);
        double luminosity = WorldCosmology.MassLuminosity(starMass);
        if (WorldCosmology.StarLifespan(starMass) < WorldCosmology.MinStarLifespanGyr) return null;

        (double innerHz, double outerHz) = WorldCosmology.HabitableZone(luminosity);
        double orbitalAu = WorldCosmology.PickOrbitalDistance(rng, innerHz, outerHz);
        if (!asMoon && WorldCosmology.ComputeOrbitalPeriodDays(orbitalAu, starMass) < MinPlanetYearDays) return null;

        double albedo = rng.NextDouble(0.25, 0.35);
        (double eqTemp, double surfTemp, orbitalAu, double greenhouse) = WorldCosmology.BalanceClimate(
            luminosity,
            orbitalAu,
            albedo,
            rng.NextDouble(28.0, 38.0),
            innerHz,
            outerHz,
            MinSurfaceTempK,
            MaxSurfaceTempK);
        if (surfTemp is < MinSurfaceTempK or > MaxSurfaceTempK) return null;
        if (!asMoon && WorldCosmology.ComputeOrbitalPeriodDays(orbitalAu, starMass) < MinPlanetYearDays) return null;

        double? giantMass = null;
        GiantAppearance? appearance = null;
        IReadOnlyList<SystemMoon> moons = Array.Empty<SystemMoon>();
        IReadOnlyList<SystemMoon> homeMoons = Array.Empty<SystemMoon>();

        if (asMoon)
        {
            double mass = rng.NextDouble(100.0, 300.0);
            giantMass = mass;

            // Rolled as a shepherd: Astra has no separate odds for a giant this close to its star.
            appearance = GiantAppearances.Sample(rng, CompanionRole.ShepherdGiant, mass);
            moons = PlaceMoonFamily(rng, starMass, orbitalAu, mass, bulk);
            SystemMoon home = Home(moons)!;
            if (home.OrbitalDistanceEarthRadii <= RocheLimit(WorldCosmology.GiantRadiusEarthRadii(mass))
                || home.DayLengthDays > WorldCosmology.MaxMoonDayDays
                || home.DayLengthDays < MinMoonDayDays)
            {
                return null;
            }
        }
        else
        {
            homeMoons = WorldCosmology.PlaceHomeMoons(rng, starMass, orbitalAu, bulk.Mass, bulk.Radius);
        }

        IReadOnlyList<CompanionPlanet> companions = WorldCosmology.PlaceCompanions(
            rng,
            starMass,
            WorldCosmology.SnowLine(luminosity),
            innerHz,
            outerHz,
            orbitalAu,
            giantMass ?? bulk.Mass,
            host: null,
            RocheLimit);

        return new LocalSystem(
            starClass, starMass, orbitalAu, albedo, greenhouse, eqTemp, surfTemp,
            giantMass, appearance, moons, homeMoons, companions);
    }

    /// <summary>Astra's limit takes every moon for a body of Earth's density, whatever its mass.</summary>
    private static double RocheLimit(double giantRadius) =>
        WorldCosmology.ComputeRocheLimitEarthRadii(giantRadius, 1.0, 1.0);

    /// <summary>
    /// The moons of the world's own giant, evenly spaced, with the inhabited one moved to the orbit
    /// that gives it a day of about one Earth day.
    /// </summary>
    private static IReadOnlyList<SystemMoon> PlaceMoonFamily(
        SplitMixRng rng, double starMass, double giantAu, double giantMass, Bulk habitable)
    {
        double inner = RocheLimit(WorldCosmology.GiantRadiusEarthRadii(giantMass)) * 1.12;
        double hill = WorldCosmology.GiantHillSphereEarthRadii(giantAu, giantMass, starMass);
        double outer = Math.Max(
            inner,
            Math.Min(hill * 0.36, WorldCosmology.MaxHabitableMoonOrbitEarthRadii(giantMass)));

        int count = 1;
        if (outer > inner * 1.18)
        {
            for (int n = 2; n <= 8; n++)
            {
                if (WorldCosmology.NthRoot(outer / inner, n - 1) < 1.18) break;
                count = n;
            }

            count = rng.NextInt(1, count + 1);
        }

        double oneDayOrbit = DetMath.Clamp(
            WorldCosmology.MoonOrbitForPeriodEarthRadii(giantMass, 1.0), inner, outer);
        var orbits = new double[count];
        double factor = count == 1 ? 1.0 : WorldCosmology.NthRoot(outer / inner, count - 1);
        for (int i = 0; i < count; i++) orbits[i] = inner * DetMath.IntPow(factor, i);

        int home = 0;
        double nearest = double.MaxValue;
        for (int i = 0; i < count; i++)
        {
            double error = Math.Abs(WorldCosmology.MoonOrbitalPeriodDays(giantMass, orbits[i]) - 1.0);
            if (error >= nearest) continue;
            nearest = error;
            home = i;
        }

        orbits[home] = oneDayOrbit;

        var moons = new List<SystemMoon>(count);
        for (int i = 0; i < count; i++)
        {
            double mass = i == home ? habitable.Mass : rng.NextDouble(0.008, 0.06);
            moons.Add(new SystemMoon(
                Index: i + 1,
                OrbitalDistanceEarthRadii: orbits[i],
                MassEarth: mass,
                RadiusEarth: i == home ? habitable.Radius : WorldCosmology.WorldRadiusFromMass(mass),
                DayLengthDays: WorldCosmology.MoonOrbitalPeriodDays(giantMass, orbits[i]),
                Habitable: i == home));
        }

        return moons;
    }

    private static SystemMoon? Home(IReadOnlyList<SystemMoon> moons)
    {
        foreach (SystemMoon moon in moons)
        {
            if (moon.Habitable) return moon;
        }

        return null;
    }

    private static LocalSystem Fallback() => new(
        StarSpectralClass.G,
        StarMass: 1.0,
        OrbitalAu: 1.0,
        Albedo: 0.30,
        Greenhouse: 33.0,
        EquilibriumTempK: 255.0,
        SurfaceTempK: 288.0,
        GiantMass: null,
        GiantAppearance: null,
        Array.Empty<SystemMoon>(),
        Array.Empty<SystemMoon>(),
        new[]
        {
            new CompanionPlanet(
                CompanionRole.ShepherdGiant,
                5.2,
                318.0,
                WorldCosmology.GiantRadiusEarthRadii(318.0),
                WorldCosmology.ComputeOrbitalPeriodDays(5.2, 1.0)),
        });

    // -----------------------------------------------------------------------
    // Comets
    // -----------------------------------------------------------------------

    private static readonly string[] InnerNames = { "Cinder", "Ember", "Flint", "Ochre", "Pumice" };
    private static readonly string[] ShepherdNames = { "Warden", "Keeper", "Bulwark", "Titan", "Sable" };
    private static readonly string[] GiantNames = { "Vault", "Anvil", "Mantle", "Ochre King", "Halo" };
    private static readonly string[] IceNames = { "Rime", "Glaze", "Floe", "Cobalt", "Indigo" };

    private static readonly string[] CometNames =
    {
        "Vesper", "Harl", "Brume", "Wyrm", "Mote", "Drift", "Harrow", "Calx", "Omen", "Lumen",
    };

    /// <summary>The comets of the save, restated as the orbits this engine keeps.</summary>
    /// <remarks>
    /// <para>Astra gives a comet a period in the world's years, a first return, a peak magnitude and
    /// a track across the sky. It gives no orbit. The period and the first return carry over as they
    /// are. The perihelion is then placed so that <see cref="Skywatch.Brightness"/> ranks the comet
    /// as its magnitude does: the great ones in the game are the great ones in the chronicle.</para>
    ///
    /// <para>The nucleus and the inclination are this engine's own reading, since Astra has neither.
    /// </para>
    /// </remarks>
    private static IReadOnlyList<SystemComet> Comets(
        long seed, double homeAu, double homeYearDays, IReadOnlyList<CompanionPlanet> companions)
    {
        SplitMixRng rng = SplitMixRng.Stream(seed, 0xC0E7);

        // The world's own orbit and its companions' come first on this stream. Only their places
        // matter here, and a name already given away costs the next one another draw.
        var used = new List<string>();
        Skip(rng, 4);
        foreach (CompanionPlanet body in companions)
        {
            Skip(rng, 5);
            if (body.Appearance is null) Skip(rng, 3);
            PickName(rng, body.Role switch
            {
                CompanionRole.ShepherdGiant => ShepherdNames,
                CompanionRole.OuterGasGiant => GiantNames,
                CompanionRole.OuterIceGiant => IceNames,
                _ => InnerNames,
            }, used);
        }

        int count = 2 + rng.NextInt(3);
        var comets = new List<SystemComet>(count);
        for (int i = 0; i < count; i++)
        {
            double roll = rng.NextDouble();
            double periodYears;
            double magnitude;
            if (roll < 0.50)
            {
                periodYears = rng.NextDouble(4.6, 12.5);
                magnitude = rng.NextDouble(3.2, 5.2);
            }
            else if (roll < 0.80)
            {
                periodYears = rng.NextDouble(16.0, 38.0);
                magnitude = rng.NextDouble(1.5, 3.8);
            }
            else
            {
                periodYears = rng.NextDouble(48.0, 88.0);
                magnitude = rng.NextDouble(-1.2, 2.2);
            }

            Skip(rng, 2);
            PickName(rng, CometNames, used);
            double firstReturn = rng.NextDouble(0.35, periodYears);
            double sweepDeg = rng.NextDouble(70.0, 115.0);
            Skip(rng, 8);

            double periodDays = periodYears * homeYearDays;
            double semiMajor = homeAu * WorldCosmology.NthRoot(periodYears * periodYears, 3);
            double nucleusKm = 2.0 + (periodYears / 10.0);
            double perihelion = homeAu * DetMath.Sqrt(nucleusKm / BrightnessOf(magnitude));

            comets.Add(new SystemComet(
                Index: i + 1,
                PerihelionAu: perihelion,
                AphelionAu: (2.0 * semiMajor) - perihelion,
                Eccentricity: 1.0 - (perihelion / semiMajor),
                InclinationDeg: 4.0 + (158.0 * ((sweepDeg - 70.0) / 45.0)),

                // Where Skywatch reads the first return from.
                ArgumentOfPeriapsisRad: DetSeries.TwoPi * (firstReturn / periodYears),
                OrbitalPeriodDays: periodDays,
                NucleusRadiusKm: nucleusKm,
                MassEarth: WorldCosmology.CometMassEarth(nucleusKm)));
        }

        return comets;
    }

    /// <summary>
    /// A peak magnitude on the scale of <see cref="Skywatch.Brightness"/>: a great comet from 1.5,
    /// a notable one from 3.25, out of sight past 5.25.
    /// </summary>
    private static double BrightnessOf(double magnitude) =>
        60.0 * DetSeries.Pow(3.0, (1.5 - magnitude) / 1.75);

    private static void Skip(SplitMixRng rng, int draws)
    {
        for (int i = 0; i < draws; i++) rng.NextDouble();
    }

    private static void PickName(SplitMixRng rng, string[] names, List<string> used)
    {
        for (int attempt = 0; attempt < names.Length * 2; attempt++)
        {
            string name = rng.Pick(names);
            if (used.Contains(name)) continue;
            used.Add(name);
            return;
        }

        used.Add(names[0] + used.Count);
    }

    // -----------------------------------------------------------------------
    // Assembly
    // -----------------------------------------------------------------------

    private static WorldCosmology Assemble(
        long seed,
        HostGalaxy galaxy,
        WorldKind kind,
        Bulk bulk,
        LocalSystem system,
        CelestialOrientation orientation)
    {
        double luminosity = WorldCosmology.MassLuminosity(system.StarMass);
        double lifespan = WorldCosmology.StarLifespan(system.StarMass);
        double yearDays = WorldCosmology.ComputeOrbitalPeriodDays(system.OrbitalAu, system.StarMass);
        (double innerHz, double outerHz) = WorldCosmology.HabitableZone(luminosity);
        SystemMoon? home = Home(system.Moons);

        var companions = new List<CompanionPlanet>(system.Companions);
        double? roche = null;
        if (system.GiantMass is { } giantMass)
        {
            // Astra keeps the giant overhead apart from the companions; this engine lists it with them.
            double radius = WorldCosmology.GiantRadiusEarthRadii(giantMass);
            roche = RocheLimit(radius);
            companions.Add(new CompanionPlanet(
                CompanionRole.HostGiant,
                system.OrbitalAu,
                giantMass,
                radius,
                yearDays,
                system.GiantAppearance,
                system.Moons));
            companions.Sort((a, b) => a.SemiMajorAxisAu.CompareTo(b.SemiMajorAxisAu));
        }

        return new WorldCosmology(
            system.StarClass,
            kind,
            system.StarMass,
            WorldCosmology.ComputeStarRadiusSolar(system.StarMass),
            luminosity,
            lifespan,
            innerHz,
            outerHz,
            system.OrbitalAu,
            yearDays,
            bulk.Mass,
            bulk.Radius,
            bulk.Density,
            bulk.Iron,
            bulk.Core,
            bulk.Gravity,
            WorldCosmology.EscapeVelocity(bulk.Mass, bulk.Radius),
            system.Albedo,
            system.Greenhouse,
            system.EquilibriumTempK,
            system.SurfaceTempK,
            system.GiantMass,
            home?.OrbitalDistanceEarthRadii,
            home?.DayLengthDays,
            roche,
            WorldCosmology.SnowLine(luminosity),
            companions,
            system.Moons,
            home?.Index,
            system.HomeMoons,
            galaxy,
            orientation,
            Comets(seed, system.OrbitalAu, yearDays, system.Companions),

            // Astra tells no deep time, so the ages are this engine's own, drawn from the same seed.
            CosmicChronology.From(unchecked((ulong)seed), galaxy, system.StarMass, lifespan));
    }
}
