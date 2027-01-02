using System.Collections;
using System.Numerics;
using System.Globalization;
using System.Security.Cryptography;
using System.Text.Json;
using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Peoples;
using HistoryEngine.Naming;
using HistoryEngine.Systems;
using HistoryEngine.Terrain;
using HistoryEngine.World;

namespace HistoryEngine.Serialization;

/// <summary>
/// Turns a simulated <see cref="WorldState"/> into the export document.
/// </summary>
public static class WorldExporter
{
    /// <summary>Reported in the export so a world file records which engine produced it.</summary>
    public const string EngineVersion = "0.14.0";

    public static WorldExport Build(
        WorldState world,
        Simulator simulator,
        long simulationSamples,
        CountingTerrainSampler? counter = null) =>
        Build(world, simulator, simulationSamples, counter, streamed: false);

    /// <summary>
    /// The same document, with its two largest sections built one row at a time as it is written.
    /// </summary>
    /// <remarks>
    /// Figures and events are nineteen bytes in twenty of a long history, and every row of them is
    /// a copy of something the world already holds. A caller that is only going to write the
    /// document has no use for all the copies at once. Each pass over those sections builds its
    /// rows again, so this is for writing once and not for reading.
    /// </remarks>
    internal static WorldExport BuildStreamed(
        WorldState world,
        Simulator simulator,
        long simulationSamples,
        CountingTerrainSampler? counter = null) =>
        Build(world, simulator, simulationSamples, counter, streamed: true);

    private static WorldExport Build(
        WorldState world,
        Simulator simulator,
        long simulationSamples,
        CountingTerrainSampler? counter,
        bool streamed)
    {
        // Built before the sample stats are read, so raster cost is attributed to the raster.
        ExportRaster raster = TerrainRaster.Build(world, world.Config.MapRasterResolution);

        long rasterSamples = counter is null
            ? 0
            : Math.Max(0, counter.SampleCount - simulationSamples);

        // The plots the world came to know of, by whom they were against.
        ILookup<EntityId, FigurePlot> plotted = world.Figures
            .SelectMany(leader => leader.Plots.Where(plot => plot.LeaderId == leader.Id && plot.WasKnown))
            .ToLookup(plot => plot.TargetId);

        IReadOnlyDictionary<int, int> likely = LikelyDays.Of(world);
        IReadOnlyList<ExportEvent> events = Rows(
            world.Chronicle.Events,
            entry => likely.TryGetValue(entry.Id, out int day) ? BuildEvent(entry) with { LikelyDay = day } : BuildEvent(entry),
            streamed);

        var narration = ToDictionary(Narration.Templates);
        if (world.Config.Prehistory is null) narration.Remove("SettlementFounded.inherited");
        if (!world.Config.EarlyCenturies)
        {
            foreach (string key in new List<string>(narration.Keys))
            {
                if (key.StartsWith("Early", StringComparison.Ordinal)) narration.Remove(key);
            }
        }

        // A feature's words ship only with the worlds that have it.
        foreach (string key in new List<string>(narration.Keys))
        {
            WorldFeatures owner = FeatureNames.Owner(Enum.Parse<EventKind>(key.Split('.')[0]));
            if (owner != WorldFeatures.None && !world.Config.Features.HasFlag(owner)) narration.Remove(key);
        }

        return new WorldExport(
            SchemaVersion: WorldExport.CurrentSchemaVersion,
            Meta: new ExportMeta(
                Seed: world.Config.Seed,
                ConfigHash: world.Config.ConfigHash,
                SystemOrderHash: simulator.SystemOrderHash,
                SystemOrder: simulator.SystemOrder,
                EngineVersion: EngineVersion,
                NarrationSyntaxVersion: Narration.SyntaxVersion,
                StartYear: world.StartYear,
                EndYear: world.EndYear,
                YearsSimulated: world.Config.Years,
                EventCount: world.Chronicle.Count,
                TerrainSampling: new ExportSampleStats(
                    SimulationSamples: simulationSamples,
                    RasterSamples: rasterSamples,
                    EstimatedGameSecondsSimulation:
                        simulationSamples * CountingTerrainSampler.GameSampleCostMs / 1000.0,
                    EstimatedGameSecondsRaster:
                        rasterSamples * CountingTerrainSampler.GameSampleCostMs / 1000.0),
                Generation: ExportGenerationRecipe.FromConfig(world.Config)),
            World: BuildWorld(world, raster),
            Regions: BuildRegions(world),
            Cultures: BuildCultures(world),
            Civilizations: BuildCivilizations(world),
            Dynasties: BuildDynasties(world),
            Settlements: BuildSettlements(world),
            TradeRoutes: BuildTradeRoutes(world),
            Figures: Rows(world.Figures, figure => BuildFigure(world, figure, plotted), streamed),
            Wars: BuildWars(world),
            Battles: BuildBattles(world),
            Religions: BuildReligions(world),
            HolySites: BuildHolySites(world),
            Houses: BuildHouses(world),
            Artifacts: BuildArtifacts(world),
            Events: events,
            ClaimTransitions: BuildClaimTransitions(world),
            ClaimStandings: BuildClaimStandings(world),
            Series: BuildSeries(world),
            Narration: narration,
            Authored: Origins.Of(world),
            Prehistory: world.Config.Prehistory is not { } census ? null : JsonSerializer.SerializeToElement(new
            {
                census = census.Snapshot,
                cultures = world.Cultures.Where(c => c.Lineage.HasValue)
                    .Select(c => new { lineage = c.Lineage, id = c.Id.ToString() }),
                settlements = world.Settlements.Where(s => s.Inherited != null)
                    .Select(s => new
                    {
                        region = s.Inherited!.Region,
                        id = s.Id.ToString(),
                        tier = SettlementTiers.ForPopulation(s.Inherited.People).ToString(),
                    }),
            }),
            Features: ExportFeatures.Of(world));
    }

    /// <summary>Serialises to the canonical compact form.</summary>
    public static string ToJson(WorldExport export, bool readable = false) =>
        JsonSerializer.Serialize(export, readable ? Json.Readable : Json.Compact);

    /// <summary>The world a seed will make, without making it. See <see cref="ExportBirth"/>.</summary>
    public static string BirthJson(ulong seed)
    {
        WorldFlavour flavour = WorldFlavour.From(seed, new MarkovNameGenerator(seed));
        WorldCosmology system = flavour.Cosmology;
        var neighbours = new List<ExportOrbit>();
        foreach (CompanionPlanet body in system.Companions)
        {
            if (body.Role != CompanionRole.HostGiant) neighbours.Add(new(body.SemiMajorAxisAu, body.MassEarth, body.RadiusEarth));
        }

        var moons = new List<ExportBirthMoon>();
        foreach (SystemMoon moon in system.HomeMoons) moons.Add(new(moon.OrbitalDistanceEarthRadii, moon.MassEarth));

        return JsonSerializer.Serialize(
            new ExportBirth(
                flavour.Name, flavour.Kind, flavour.Designation, flavour.ParentName,
                WorldFormation.From(seed, system),
                BuildGalaxy(system.Galaxy),
                new(system.StarClass, system.StarRadiusSolar, system.LuminositySolar),
                new(system.OrbitalDistanceAu, system.ParentGiantMassEarth ?? system.WorldMassEarth),
                neighbours,
                moons),
            Json.Compact);
    }

    /// <summary>
    /// Serialises straight to a stream, producing exactly the bytes <see cref="ToJson"/> would.
    /// </summary>
    /// <remarks>
    /// The string form holds the whole document at two bytes a character before the first byte
    /// reaches the disk, which for a three-thousand-year history is half a gigabyte of nothing.
    /// </remarks>
    public static void WriteJson(Stream destination, WorldExport export, bool readable = false) =>
        JsonSerializer.Serialize(destination, export, readable ? Json.Readable : Json.Compact);

    public static WorldExport FromJson(string json) =>
        JsonSerializer.Deserialize<WorldExport>(json, Json.Compact)
        ?? throw new InvalidOperationException("World export deserialised to null.");

    /// <summary>
    /// SHA-256 of the canonical serialisation, excluding every number that versions the file
    /// rather than describes the history.
    /// </summary>
    /// <remarks>
    /// <para>The value the golden determinism test pins. Because the export carries no timestamp
    /// and every collection in it has a defined order, identical inputs must produce an identical
    /// digest — and any accidental nondeterminism anywhere in the engine surfaces here rather
    /// than as a subtly different history nobody notices.</para>
    ///
    /// <para><b>The digest answers one question: did the history for this seed change?</b> So the
    /// three numbers that describe the <em>file</em> rather than the world are cleared first —
    /// <see cref="ExportMeta.EngineVersion"/>, <see cref="WorldExport.SchemaVersion"/> and
    /// <see cref="ExportMeta.NarrationSyntaxVersion"/>. None of them is part of a history. Leaving
    /// one in means a release, a new exported field, or a template-grammar change fails the golden
    /// test and is answered by regenerating the golden — which is exactly the reflex the test
    /// exists to prevent: regenerate often enough for reasons that are fine and you will
    /// regenerate the one time it was not.</para>
    ///
    /// <para>Only <see cref="ExportMeta.EngineVersion"/> was excluded originally, and the cost of
    /// the omission was visible: four consecutive milestones each bumped the schema and each
    /// regenerated this digest, so the golden moved five times for four real changes in
    /// behaviour and nobody could tell by looking which move was which. All three still travel in
    /// the export, where a viewer reads them to decide whether it understands the file.</para>
    ///
    /// <para>Adding a field to the export still moves the digest, and should: a world that carries
    /// new facts is a new export even when the simulation behind it is unchanged. What no longer
    /// moves it is renumbering the contract that describes those facts.</para>
    /// </remarks>
    public static string Fingerprint(WorldExport export)
    {
        WorldExport world = export with
        {
            SchemaVersion = 0,
            Meta = export.Meta with
            {
                EngineVersion = string.Empty,
                NarrationSyntaxVersion = 0,
            },
        };

        using SHA256 digest = SHA256.Create();
        using (var sink = new CryptoStream(Stream.Null, digest, CryptoStreamMode.Write))
        {
            WriteJson(sink, world);
        }

        return Convert.ToHexString(digest.Hash!).ToLowerInvariant();
    }

    private static ExportWorld BuildWorld(WorldState world, ExportRaster raster)
    {
        var rivers = new List<ExportRiver>();
        foreach (Hydrology.RiverSegment reach in world.Terrain.Hydrology.RiverSegments())
        {
            rivers.Add(new ExportRiver(
                reach.FromX, reach.FromZ, reach.ToX, reach.ToZ, reach.Strength));
        }

        return new ExportWorld(
            Name: world.Flavour.Name,
            Kind: world.Flavour.Kind,
            Designation: world.Flavour.Designation,
            ParentName: world.Flavour.ParentName,
            MoonIndex: world.Flavour.MoonIndex,
            Cosmology: BuildCosmology(world.Flavour.Cosmology, world.StartYear, world.EndYear),
            MinX: world.Terrain.Bounds.MinX,
            MinZ: world.Terrain.Bounds.MinZ,
            Width: world.Terrain.Bounds.Width,
            Height: world.Terrain.Bounds.Height,
            RegionSize: world.Config.RegionSize,
            TerrainStride: world.Config.TerrainStride,
            EastWestPeriodic: world.Config.EastWestPeriodic,
            Capabilities: world.Terrain.Capabilities.ToString(),
            Raster: raster,
            Rivers: rivers,
            Relief: PlanetRelief.Build(world),
            Formation: WorldFormation.From(world.Config.Seed, world.Flavour.Cosmology));
    }

    private static ExportCosmology BuildCosmology(
        WorldCosmology cosmology, int startYear, int endYear)
    {
        var checks = new List<ExportCosmologyCheck>(cosmology.Checks.Count);
        foreach (CosmologyCheck check in cosmology.Checks)
        {
            checks.Add(new ExportCosmologyCheck(check.Label, check.Passed, check.Detail));
        }

        return new ExportCosmology(
            Galaxy: BuildGalaxy(cosmology.Galaxy),
            StarClass: cosmology.StarClass,
            StarMassSolar: cosmology.StarMassSolar,
            StarRadiusSolar: cosmology.StarRadiusSolar,
            LuminositySolar: cosmology.LuminositySolar,
            StarLifespanGyr: cosmology.StarLifespanGyr,
            HabitableZoneInnerAu: cosmology.HabitableZoneInnerAu,
            HabitableZoneOuterAu: cosmology.HabitableZoneOuterAu,
            OrbitalDistanceAu: cosmology.OrbitalDistanceAu,
            OrbitalPeriodDays: cosmology.OrbitalPeriodDays,
            WorldMassEarth: cosmology.WorldMassEarth,
            WorldRadiusEarth: cosmology.WorldRadiusEarth,
            MeanDensityEarth: cosmology.MeanDensityEarth,
            BulkIronMassFraction: cosmology.BulkIronMassFraction,
            CoreMassFraction: cosmology.CoreMassFraction,
            SurfaceGravityG: cosmology.SurfaceGravityG,
            EscapeVelocityKmS: cosmology.EscapeVelocityKmS,
            BondAlbedo: cosmology.BondAlbedo,
            GreenhouseDeltaC: cosmology.GreenhouseDeltaC,
            EquilibriumTempK: cosmology.EquilibriumTempK,
            SurfaceTempK: cosmology.SurfaceTempK,
            ParentGiantMassEarth: cosmology.ParentGiantMassEarth,
            MoonOrbitalDistanceEarthRadii: cosmology.MoonOrbitalDistanceEarthRadii,
            MoonDayLengthDays: cosmology.MoonDayLengthDays,
            RocheLimitEarthRadii: cosmology.RocheLimitEarthRadii,
            SnowLineAu: cosmology.SnowLineAu,
            Companions: BuildCompanions(cosmology.Companions),
            Moons: BuildMoons(cosmology.Moons),
            HabitableMoonIndex: cosmology.HabitableMoonIndex,
            HomeMoons: BuildMoons(cosmology.HomeMoons),
            Orientation: BuildOrientation(cosmology.Orientation),
            Comets: BuildComets(cosmology.Comets),
            Apparitions: BuildApparitions(cosmology, startYear, endYear),
            IsHabitable: cosmology.IsHabitable,
            Checks: checks);
    }

    private static ExportGalaxy BuildGalaxy(HostGalaxy galaxy)
    {
        GalaxyBlueprint blueprint = galaxy.Blueprint;
        GalacticLocation location = galaxy.Location;
        return new ExportGalaxy(
            blueprint.Morphology,
            blueprint.StellarMassSolar,
            blueprint.DiskScaleLengthKpc,
            blueprint.ThinDiskScaleHeightPc,
            blueprint.BulgeToDiskMass,
            blueprint.SolarAnalogMetallicityFeH,
            blueprint.MetallicityGradientDexPerKpc,
            blueprint.MetallicityScatterDex,
            blueprint.SpiralArmCount,
            blueprint.SpiralPitchDeg,
            blueprint.InnerHabitableRadiusKpc,
            blueprint.OuterHabitableRadiusKpc,
            blueprint.SersicIndex,
            blueprint.AxisRatio,
            blueprint.MetallicityReferenceRadiusKpc,
            new ExportGalacticLocation(
                location.GalactocentricRadiusKpc,
                location.AzimuthRad,
                location.HeightPc,
                location.MetallicityFeH,
                location.InSpiralArm,
                location.LocalStellarDensityRelativeToSolar,
                location.SupernovaRateRelativeToSolar),
            galaxy.CanHostIronCore,
            galaxy.CanHostOres);
    }

    private static List<ExportComet> BuildComets(IReadOnlyList<SystemComet> comets)
    {
        var list = new List<ExportComet>(comets.Count);
        foreach (SystemComet comet in comets)
        {
            list.Add(new ExportComet(
                comet.Index,
                comet.PerihelionAu,
                comet.AphelionAu,
                comet.Eccentricity,
                comet.InclinationDeg,
                comet.ArgumentOfPeriapsisRad,
                comet.OrbitalPeriodDays,
                comet.NucleusRadiusKm,
                comet.MassEarth));
        }

        return list;
    }

    private static List<ExportCompanionPlanet> BuildCompanions(IReadOnlyList<CompanionPlanet> companions)
    {
        var list = new List<ExportCompanionPlanet>(companions.Count);
        foreach (CompanionPlanet body in companions)
        {
            list.Add(new ExportCompanionPlanet(
                body.Role,
                body.RoleLabel,
                body.SemiMajorAxisAu,
                body.MassEarth,
                body.RadiusEarth,
                body.OrbitalPeriodDays,
                BuildAppearance(body.Appearance),
                BuildMoons(body.Moons)));
        }

        return list;
    }

    private static List<ExportSystemMoon> BuildMoons(IReadOnlyList<SystemMoon> moons)
    {
        var list = new List<ExportSystemMoon>(moons.Count);
        foreach (SystemMoon moon in moons)
        {
            list.Add(new ExportSystemMoon(
                moon.Index,
                moon.DisplayName,
                moon.OrbitalDistanceEarthRadii,
                moon.MassEarth,
                moon.RadiusEarth,
                moon.DayLengthDays,
                moon.Habitable));
        }

        return list;
    }

    private static ExportCelestialOrientation BuildOrientation(CelestialOrientation orientation) =>
        new(
            orientation.PoleGalacticLongitudeRad,
            orientation.PoleGalacticLatitudeRad,
            orientation.RightAscensionOriginRollRad,
            orientation.PoleTiltFromGalacticPoleDeg);

    private static ExportGiantAppearance? BuildAppearance(GiantAppearance? appearance)
    {
        if (appearance is null) return null;

        return new ExportGiantAppearance(
            appearance.ObliquityDeg,
            appearance.Retrograde,
            appearance.RotationPeriodHours,
            appearance.AscendingNodeDeg,
            appearance.BandCount,
            new ExportTint(appearance.BandLightR, appearance.BandLightG, appearance.BandLightB),
            new ExportTint(appearance.BandDarkR, appearance.BandDarkG, appearance.BandDarkB),
            appearance.Storm is { } storm
                ? new ExportPlanetStorm(
                    storm.Name,
                    storm.LatitudeDeg,
                    storm.LongitudeSpanDeg,
                    storm.LatitudeSpanDeg,
                    storm.AgeYears,
                    new ExportTint(storm.TintR, storm.TintG, storm.TintB))
                : null,
            appearance.Ring is { } ring
                ? new ExportPlanetRing(
                    ring.InnerRadiusPlanetRadii,
                    ring.OuterRadiusPlanetRadii,
                    ring.OpticalDepth,
                    ring.DivisionRadiusPlanetRadii,
                    ring.Composition,
                    ring.CompositionLabel,
                    new ExportTint(ring.TintR, ring.TintG, ring.TintB))
                : null,
            GiantAppearances.RingOpenness(appearance),
            GiantAppearances.RingBrightnessBoostMagnitudes(appearance));
    }

    private static List<ExportRegion> BuildRegions(WorldState world)
    {
        var list = new List<ExportRegion>(world.Regions.Count);

        foreach (Region region in world.Regions)
        {
            list.Add(new ExportRegion(
                Id: region.Id,
                Name: world.NameOf(region.Id),
                MinX: region.Bounds.MinX,
                MinZ: region.Bounds.MinZ,
                Width: region.Bounds.Width,
                Height: region.Bounds.Height,
                Biome: region.Biome,
                Fertility: region.Fertility,
                Habitability: region.Habitability,
                MeanHeight: region.MeanHeight,
                IsLand: region.IsLand,
                HasRiver: region.HasRiver,
                IsCoastal: region.IsCoastal,
                Owner: OrNull(region.Owner),
                Adjacent: region.AdjacentRegions.ToArray()));
        }

        return list;
    }

    /// <summary>How many example names per category the lexicon carries.</summary>
    private const int LexiconSampleCount = 6;

    private static List<ExportCulture> BuildCultures(WorldState world)
    {
        var list = new List<ExportCulture>(world.Cultures.Count);
        var markov = world.Names as MarkovNameGenerator;

        foreach (Culture culture in world.Cultures)
        {
            list.Add(new ExportCulture(
                Id: culture.Id,
                Name: culture.Name,
                Government: culture.Government,
                RulerTitle: culture.RulerTitle,
                SuccessionLaw: culture.Succession,
                TermYears: culture.TermYears,
                Aggression: culture.Values.Aggression,
                Expansionism: culture.Values.Expansionism,
                Piety: culture.Values.Piety,
                Tradition: culture.Values.Tradition,
                Mercantile: culture.Values.Mercantile,
                Learning: culture.Values.Learning,
                Lexicon: BuildLexicon(markov, culture)));
        }

        return list;
    }

    /// <summary>
    /// Describes a culture's language, or an empty lexicon when names are placeholders.
    /// </summary>
    /// <remarks>
    /// Sample names are drawn from a stream keyed on the culture and a fixed purpose, so they are
    /// reproducible, and from indices far outside the world's entity range so they cannot be
    /// mistaken for — or collide with — an entity that actually exists.
    /// </remarks>
    private static ExportLexicon BuildLexicon(MarkovNameGenerator? markov, Culture culture)
    {
        if (markov is null)
        {
            return new ExportLexicon(
                Array.Empty<ExportLexiconSource>(),
                Array.Empty<string>(),
                Array.Empty<string>(),
                Array.Empty<string>());
        }

        NamingLanguage language = markov.LanguageOf(culture);

        var sources = new List<ExportLexiconSource>(language.Sources.Count);
        foreach (NamingLanguage.CorpusWeight source in language.Sources)
        {
            sources.Add(new ExportLexiconSource(source.Family, source.Weight));
        }

        var shifts = new List<string>(language.Mutations.Count);
        foreach (MutationRule rule in language.Mutations) shifts.Add(rule.ToString());

        var people = new List<string>(LexiconSampleCount);
        var places = new List<string>(LexiconSampleCount);

        IRng peopleStream = new Pcg32(language.Seed).Fork("lexicon.people", culture.Id.ToDiscriminator());
        IRng placeStream = new Pcg32(language.Seed).Fork("lexicon.places", culture.Id.ToDiscriminator());

        for (int i = 0; i < LexiconSampleCount; i++)
        {
            people.Add(language.Person(peopleStream));
            places.Add(language.Place(placeStream));
        }

        return new ExportLexicon(sources, shifts, people, places);
    }

    private static List<ExportCivilization> BuildCivilizations(WorldState world)
    {
        var list = new List<ExportCivilization>(world.Civilizations.Count);

        foreach (Civilization civilization in world.Civilizations)
        {
            list.Add(new ExportCivilization(
                Id: civilization.Id,
                Name: civilization.Name,
                CultureId: civilization.CultureId,
                FoundedYear: civilization.FoundedYear,
                EndedYear: civilization.EndedYear,
                CapitalId: OrNull(civilization.CapitalId),
                CurrentRulerId: OrNull(civilization.CurrentRulerId),
                RulingDynastyId: OrNull(civilization.RulingDynastyId),
                RegentId: OrNull(civilization.RegentId),
                StateReligionId: OrNull(civilization.StateReligionId),
                RulerSinceYear: civilization.RulerSinceYear,
                Population: civilization.Population,
                PeakPopulation: civilization.PeakPopulation,
                Fortunes: Snapshot(civilization.Fortunes),
                EffectiveValues: new ExportValues(
                    civilization.EffectiveValues.Aggression,
                    civilization.EffectiveValues.Expansionism,
                    civilization.EffectiveValues.Piety,
                    civilization.EffectiveValues.Tradition,
                    civilization.EffectiveValues.Mercantile,
                    civilization.EffectiveValues.Learning),
                RulerIds: civilization.RulerIds.ToArray(),
                SettlementIds: civilization.SettlementIds.ToArray(),
                TerritoryRegionIds: civilization.TerritoryRegionIds.ToArray(),
                Relations: BuildRelations(civilization),
                Allies: BuildAlliances(civilization)));
        }

        return list;
    }

    /// <summary>
    /// A realm's opinion of everyone it has ever met, in id order.
    /// </summary>
    /// <remarks>
    /// The truce is folded in here rather than carried as a list of its own, because a truce is
    /// only ever read alongside the opinion it is holding in check — "hates them, and cannot do
    /// anything about it until 214" is one fact about one pair of realms.
    /// </remarks>
    private static List<ExportRelation> BuildRelations(Civilization civilization)
    {
        var list = new List<ExportRelation>(civilization.Relations.Count);

        foreach (KeyValuePair<EntityId, double> relation in civilization.Relations)
        {
            int truce = civilization.Truces.GetOrDefault(relation.Key, int.MinValue);

            list.Add(new ExportRelation(
                relation.Key, relation.Value, truce == int.MinValue ? null : truce));
        }

        return list;
    }

    private static List<ExportAlliance> BuildAlliances(Civilization civilization)
    {
        var list = new List<ExportAlliance>(civilization.Allies.Count);

        foreach (KeyValuePair<EntityId, int> pact in civilization.Allies)
        {
            list.Add(new ExportAlliance(pact.Key, pact.Value));
        }

        return list;
    }

    private static List<ExportWar> BuildWars(WorldState world)
    {
        var list = new List<ExportWar>(world.Wars.Count);

        foreach (War war in world.Wars)
        {
            list.Add(new ExportWar(
                Id: war.Id,
                Name: war.Name,
                Cause: war.Cause,
                ClaimedRelicId: OrNull(war.ClaimedRelicId),
                AggressorReligionId: OrNull(war.AggressorReligionId),
                DefenderReligionId: OrNull(war.DefenderReligionId),
                Outcome: war.Outcome,
                StartYear: war.StartYear,
                EndYear: war.EndYear,
                AggressorId: war.AggressorId,
                DefenderId: war.DefenderId,
                Attackers: war.Attackers.ToArray(),
                Defenders: war.Defenders.ToArray(),
                BattleIds: war.BattleIds.ToArray(),
                CededRegionIds: war.CededRegionIds.ToArray(),
                AttackerLosses: war.AttackerLosses,
                DefenderLosses: war.DefenderLosses));
        }

        return list;
    }

    private static List<ExportBattle> BuildBattles(WorldState world)
    {
        var list = new List<ExportBattle>(world.Battles.Count);

        foreach (Battle battle in world.Battles)
        {
            list.Add(new ExportBattle(
                Id: battle.Id,
                Name: battle.Name,
                WarId: battle.WarId,
                Year: battle.Year,
                Day: battle.Day,
                EndYear: battle.EndYear,
                EndDay: battle.EndDay,
                RegionId: battle.RegionId,
                SettlementId: OrNull(battle.SettlementId),
                WasSiege: battle.IsSiege,
                SiegeOutcome: battle.SiegeOutcome,
                AttackerId: battle.AttackerId,
                DefenderId: battle.DefenderId,
                VictorId: battle.VictorId,
                AttackerCommanderId: OrNull(battle.AttackerCommanderId),
                DefenderCommanderId: OrNull(battle.DefenderCommanderId),
                AttackerStrength: battle.AttackerStrength,
                DefenderStrength: battle.DefenderStrength,
                AttackerLosses: battle.AttackerLosses,
                DefenderLosses: battle.DefenderLosses,
                Sacked: battle.Sacked));
        }

        return list;
    }

    private static List<ExportDynasty> BuildDynasties(WorldState world)
    {
        var list = new List<ExportDynasty>(world.Dynasties.Count);

        foreach (Dynasty house in world.Dynasties)
        {
            list.Add(new ExportDynasty(
                Id: house.Id,
                Name: house.Name,
                CultureId: house.CultureId,
                FoundedYear: house.FoundedYear,
                EndedYear: house.EndedYear,
                FounderId: house.FounderId,
                OriginCivilizationId: OrNull(house.OriginCivilizationId),
                RulerIds: house.RulerIds.ToArray(),
                MemberIds: house.MemberIds.ToArray()));
        }

        return list;
    }

    private static List<ExportSettlement> BuildSettlements(WorldState world)
    {
        var list = new List<ExportSettlement>(world.Settlements.Count);

        // Both surveyed once for the whole table, as the yearly tick does, rather than per
        // settlement: each per-settlement query walks a whole table of its own.
        TradeTraffic traffic = TradeRoutes.TrafficBySettlement(world);
        Hinterland hinterland = Hinterland.Survey(world);
        RouteNeighbours routes = RouteNeighbours.Survey(world);

        foreach (Settlement settlement in world.Settlements)
        {
            list.Add(new ExportSettlement(
                Id: settlement.Id,
                Name: settlement.Name,
                CivilizationId: settlement.CivilizationId,
                FoundedBy: OrNull(settlement.FoundedBy),
                RegionId: settlement.RegionId,
                X: settlement.X,
                Z: settlement.Z,
                Tier: settlement.Tier,
                Specialization: settlement.Specialization,
                SpecializedYear: settlement.SpecializedYear,
                Population: settlement.Population,
                PeakPopulation: settlement.PeakPopulation,
                FoundedYear: settlement.FoundedYear,
                AbandonedYear: settlement.AbandonedYear,
                YearsDepressed: settlement.YearsDepressed,
                IsCapital: settlement.IsCapital,
                IsFortified: settlement.IsFortified,
                ReligionId: OrNull(settlement.ReligionId),
                ConvertedYear: settlement.ConvertedYear,
                Site: settlement.Site,
                Fortunes: Snapshot(settlement.Fortunes),
                Support: SupportOf(world, settlement, traffic, hinterland, routes),
                CraftSupplyChanges: settlement.CraftSupplyChanges?.ToArray(),
                Practices: BuildPractices(settlement),
                Trades: settlement.TradesIn(world),
                Year: YearOf(world, settlement)));
        }

        return list;
    }

    /// <summary>How warm each season is where the town stands, and what it is called there.</summary>
    private static ExportTownYear YearOf(WorldState world, Settlement settlement)
    {
        Region ground = world.Regions[settlement.RegionId];
        int size = world.Config.WorldSize;
        int count = world.Config.Calendar.SeasonsPerYear;
        var warmth = new double[count];

        for (int season = 0; season < count; season++)
        {
            warmth[season] = Math.Round(Seasons.Warmth(ground, season, count, size, world.Config.Latitudes), 1);
        }

        IReadOnlyList<string> names = Ways.SeasonsAt(world, settlement);
        LocalYear local = LocalYear.Of(ground, world.Config.Calendar.DaysPerYear, size, world.Config.Latitudes);
        return new ExportTownYear(
            warmth, names.Count == 0 ? null : names, local.Parts.Select(part => new ExportSeasonPart(part.From, part.Kind)).ToList());
    }

    /// <summary>The settlement's learned crafts in order of arrival, or null if it never held one.</summary>
    private static List<ExportPractice>? BuildPractices(Settlement settlement)
    {
        if (settlement.Practices.Count == 0) return null;

        var list = new List<ExportPractice>(settlement.Practices.Count);

        foreach (PracticeHolding holding in settlement.Practices)
        {
            list.Add(new ExportPractice(
                Craft: holding.Craft,
                SinceYear: holding.Since,
                Origin: holding.Origin,
                CarrierId: OrNull(holding.CarrierId),
                FromSettlementId: OrNull(holding.FromSettlementId),
                LostYear: holding.LostYear,
                Loss: holding.IsHeld ? null : holding.Loss));
        }

        return list;
    }

    /// <summary>
    /// What is feeding a settlement as the chronicle closes, or null if it stands empty.
    /// </summary>
    /// <remarks>
    /// Measured against the final year's harvest, traffic and neighbours, so it describes the world
    /// the export is a picture of. An abandoned settlement gets nothing rather than a stale reading
    /// from the year it emptied.
    /// </remarks>
    private static ExportSupport? SupportOf(
        WorldState world, Settlement settlement, TradeTraffic traffic, Hinterland hinterland,
        RouteNeighbours routes)
    {
        if (!settlement.IsActive) return null;
        if (!world.Civilizations.Contains(settlement.CivilizationId)) return null;

        Civilization civilization = world.Civilizations[settlement.CivilizationId];
        Region region = world.Regions[settlement.RegionId];

        SettlementSupport support = PopulationSystem.SupportFor(
            world,
            civilization,
            world.CultureOf(civilization),
            settlement,
            region,
            world.FoodOf(settlement, region, world.EndYear),
            traffic.At(settlement.Id),
            hinterland.ShareFor(world, settlement),
            Crafts.Shortfall(world, settlement, routes));

        return new ExportSupport(
            Capacity: (int)Math.Round(support.Capacity),
            FromSite: (int)Math.Round(support.FromSite),
            FromLand: (int)Math.Round(support.FromLand),
            FromTrade: (int)Math.Round(support.FromTrade),
            LandShare: Math.Round(support.LandShare, 3),
            RouteTraffic: Math.Round(support.RouteTraffic, 3),
            Principal: support.Principal,
            Sent: support.Sent >= 0.5 ? (int)Math.Round(support.Sent) : null);
    }

    private static List<ExportTradeRoute> BuildTradeRoutes(WorldState world)
    {
        var list = new List<ExportTradeRoute>(world.TradeRoutes.Count);

        foreach (TradeRoute route in world.TradeRoutes)
        {
            list.Add(new ExportTradeRoute(
                Id: route.Id,
                SettlementAId: route.SettlementAId,
                SettlementBId: route.SettlementBId,
                Mode: route.Mode,
                Status: route.Status,
                FoundedYear: route.FoundedYear,
                EndedYear: route.EndedYear,
                Traffic: route.Traffic,
                PeakTraffic: route.PeakTraffic,
                Road: ExportRoadOf(route),
                Ways: ExportWaysOf(route)));
        }

        return list;
    }

    /// <summary>
    /// The route's road, flattened to an <c>[x, z, x, z, …]</c> run of coordinates.
    /// </summary>
    /// <remarks>
    /// A flat integer list rather than a list of point objects, because the viewer reads it as one
    /// polyline and a per-point record would spend the field names again at every corner. Rivers
    /// are exported as independent segments for the opposite reason: they are a graph rather than a
    /// line, and each reach carries a strength of its own.
    /// </remarks>
    private static ExportRoad? ExportRoadOf(TradeRoute route)
    {
        if (route.Road is not { } road) return null;

        var points = new List<int>(road.Points.Count * 2);
        foreach (RoadPoint point in road.Points)
        {
            points.Add(point.X);
            points.Add(point.Z);
        }

        return new ExportRoad(
            Grade: road.Grade,
            BuiltYear: road.BuiltYear,
            PavedYear: road.PavedYear,
            Length: Math.Round(road.Length, 1),
            Points: points);
    }

    private static List<ExportRouteWay>? ExportWaysOf(TradeRoute route)
    {
        if (route.Ways.Count == 0) return null;

        var ways = new List<ExportRouteWay>(route.Ways.Count);
        foreach (RouteWay way in route.Ways)
        {
            ways.Add(new ExportRouteWay(way.Since, way.Kind, Math.Round(way.Length, 1)));
        }

        return ways;
    }

    private static List<ExportReligion> BuildReligions(WorldState world)
    {
        var list = new List<ExportReligion>(world.Religions.Count);

        foreach (Religion religion in world.Religions)
        {
            list.Add(new ExportReligion(
                Id: religion.Id,
                Name: religion.Name,
                CultureId: religion.CultureId,
                FounderId: OrNull(religion.FounderId),
                OriginSettlementId: religion.OriginSettlementId,
                ParentId: OrNull(religion.ParentId),
                FoundedYear: religion.FoundedYear,
                EndedYear: religion.EndedYear,
                Fervour: religion.Fervour,
                Character: ExportCharacter(religion.Character),
                PeakSettlements: religion.PeakSettlements,
                SettlementIds: religion.SettlementIds.ToArray(),
                Canon: religion.Canon));
        }

        return list;
    }

    private static ExportFaithCharacter ExportCharacter(FaithCharacter character) => new(
        Deity: character.Deity,
        Afterlife: character.Afterlife,
        Soul: character.Soul,
        Authority: character.Authority,
        Clergy: character.Clergy,
        CelibateClergy: character.CelibateClergy,
        Wealth: character.Wealth,
        Dogma: character.Dogma,
        Prayer: character.Prayer,
        Diet: character.Diet,
        Dress: character.Dress,
        Festival: character.Festival,
        Fervour: character.Fervour,
        Zealotry: character.Zealotry,
        Tolerance: character.Tolerance,
        SchismProneness: character.SchismProneness,
        Syncretism: character.Syncretism);

    private static List<ExportHolySite> BuildHolySites(WorldState world)
    {
        var list = new List<ExportHolySite>(world.HolySites.Count);

        foreach (HolySite site in world.HolySites)
        {
            HolySiteDescription d = site.Description;
            list.Add(new ExportHolySite(
                Id: site.Id,
                Name: site.Name,
                Kind: site.Kind,
                ReligionId: site.ReligionId,
                RegionId: site.RegionId,
                SettlementId: OrNull(site.SettlementId),
                X: site.X,
                Z: site.Z,
                FoundedYear: site.FoundedYear,
                Description: new ExportHolySiteDescription(
                    Tradition: d.Tradition,
                    DedicationKind: d.DedicationKind,
                    Dedication: d.Dedication,
                    Style: d.Style,
                    Atmosphere: d.Atmosphere,
                    Scale: d.Scale,
                    Capacity: d.Capacity,
                    HasStatue: d.HasStatue,
                    FocalPoint: d.FocalPoint,
                    Offering: d.Offering,
                    DedicateeId: OrNull(d.DedicateeId),
                    DedicateeEventId: d.DedicateeEventId is { } told ? world.Chronicle.IdNow(told) : null,
                    ByAuthor: d.ByAuthor)));
        }

        return list;
    }

    private static List<ExportHouse> BuildHouses(WorldState world)
    {
        var list = new List<ExportHouse>(world.HousesOfLetters.Count);
        foreach (HouseOfLetters house in world.HousesOfLetters)
        {
            list.Add(new ExportHouse(
                Id: house.Id,
                Name: house.Name,
                Kind: house.Kind,
                SettlementId: house.SettlementId,
                RegionId: house.RegionId,
                PatronId: house.PatronId,
                HolySiteId: OrNull(house.HolySiteId),
                FormerId: OrNull(house.FormerId),
                FoundedYear: house.FoundedYear,
                EndYear: house.EndYear,
                Ending: house.Ending,
                EndCause: house.EndCause,
                Description: house.Description));
        }

        return list;
    }

    private static List<ExportArtifact> BuildArtifacts(WorldState world)
    {
        var list = new List<ExportArtifact>(world.Artifacts.Count);
        Shelves shelves = Shelves.Count(world);

        foreach (Artifact artifact in world.Artifacts)
        {
            var provenance = new List<ExportProvenance>(artifact.Provenance.Count);
            foreach (ArtifactHolding holding in artifact.Provenance)
            {
                provenance.Add(new ExportProvenance(
                    Year: holding.Year,
                    SettlementId: OrNull(holding.SettlementId),
                    OwnerId: OrNull(holding.OwnerId),
                    How: holding.How,
                    Fate: holding.Fate,
                    HouseId: OrNull(holding.LostWithId)));
            }

            list.Add(new ExportArtifact(
                Id: artifact.Id,
                Name: artifact.Name,
                Kind: artifact.Kind,
                CreatorId: OrNull(artifact.CreatorId),
                PatronId: OrNull(artifact.PatronId),
                OriginSettlementId: artifact.OriginSettlementId,
                ReligionId: OrNull(artifact.ReligionId),
                TomeContents: BuildTomeContents(world, artifact.TomeContents, shelves),
                CreatedYear: artifact.CreatedYear,
                HolderId: OrNull(artifact.HolderId),
                OwnerId: OrNull(artifact.OwnerId),
                LostYear: artifact.LostYear,
                Provenance: provenance,
                Dyed: artifact.Dyed ? true : null,
                HouseId: artifact.TomeContents is not null && world.Settlements.Contains(artifact.HolderId)
                    ? shelves.HouseAt(artifact.HolderId)?.Id
                    : null));
        }

        return list;
    }

    private static ExportTomeContents? BuildTomeContents(WorldState world, TomeContents? contents, Shelves shelves)
    {
        if (contents is null) return null;

        var copies = new List<ExportTomeCopy>(contents.Copies.Count);
        foreach (TomeCopy copy in contents.Copies)
        {
            copies.Add(new ExportTomeCopy(
                Year: copy.Year,
                SettlementId: copy.SettlementId,
                SourceSettlementId: copy.SourceSettlementId,
                LostYear: copy.LostYear,
                LostCause: copy.LostHow,
                Illuminated: copy.Illuminated ? true : null,
                LostFate: copy.LostFate,
                Recovered: copy.Recovered ? true : null,
                HouseId: copy.IsExtant ? shelves.HouseAt(copy.SettlementId)?.Id : OrNull(copy.LostWithId)));
        }

        var sections = new List<ExportTomeSection>(contents.Sections.Count);
        foreach (TomeSection section in contents.Sections)
        {
            sections.Add(new ExportTomeSection(
                Heading: section.Heading,
                Text: section.Text,
                References: section.References.ToArray(),
                Year: section.Year,
                Entries: section.Entries is { Count: > 0 } ? section.Entries : null,
                Claim: section.Claim is { } claim ? new ExportCarriedClaim(claim.ClaimantId, claim.ClaimId) : null));
        }

        var carries = new List<ExportCarriedClaim>(contents.Carries.Count);
        foreach (ClaimRef carried in contents.Carries)
        {
            carries.Add(new ExportCarriedClaim(carried.ClaimantId, carried.ClaimId));
        }

        return new ExportTomeContents(
            Kind: contents.Kind,
            SubjectId: contents.SubjectId,
            ContextId: OrNull(contents.ContextId),
            CopyLimit: contents.CopyLimit,
            Carries: carries,
            Copies: copies,
            Sections: sections,
            Basis: contents.Basis,
            Teaches: contents.Teaches is { } teaching
                ? new ExportTomeTeaching(teaching.Craft, teaching.Grounds.ToArray())
                : null,
            AuthorTitle: contents.Author?.Title,
            AuthorHouseId: contents.Author is { } author ? OrNull(author.HouseId) : null,
            Told: contents.Told is { } told ? BuildTold(world.Figures[contents.SubjectId], told) : null,
            Sources: contents.Sources.Count > 0 ? contents.Sources.ToArray() : null,
            Slips: contents.Slips.Count > 0 ? contents.Slips : null,
            After: contents.Kind is TomeContentKind.Annals or TomeContentKind.RealmChronicle
                && WrittenAnnals.After(world, contents, world.Now.Year) is { Count: > 0 } after ? after : null);
    }

    /// <summary>Whole sentences the books themselves use, so a viewer has one way to read both.</summary>
    private static ExportLifeTold BuildTold(Figure subject, LifeTold told) => new(
        TurnYear: told.Turn?.Year,
        Turn: Legends.TurnSentence(told),
        Motive: told.Motive is { } motive ? Pronouns.Of(subject).Subject + " wanted " + motive.Text + "." : null,
        CompanionId: OrNull(told.CompanionId),
        Ending: told.Ending?.Text);

    private static ExportFigure BuildFigure(WorldState world, Figure figure, ILookup<EntityId, FigurePlot> plotted)
    {
        var titles = new List<ExportTitle>(figure.Offices.Count);
        foreach (OfficeHolding holding in figure.Offices)
        {
            titles.Add(new ExportTitle(
                Kind: holding.Kind,
                Title: holding.Title,
                CivilizationId: holding.CivilizationId,
                FromYear: holding.FromYear,
                ToYear: holding.ToYear,
                ScopeId: OrNull(holding.ScopeId),
                GrantedBy: OrNull(holding.GrantedBy),
                Claim: holding.Claim,
                // Only a mastery has one, so this is null on every other row rather than a
                // None that every reader would have to know to ignore.
                Craft: holding.Craft == Craft.None ? null : holding.Craft));
        }

        return new ExportFigure(
            Id: figure.Id,
            // The styled name, numeral and all — the viewer shows what the chronicle says.
            Name: figure.FullName,
            Sex: figure.Sex,
            CivilizationId: figure.CivilizationId,
            CultureId: figure.CultureId,
            ReligionId: OrNull(figure.ReligionId),
            DynastyId: OrNull(figure.DynastyId),
            BirthYear: figure.BirthYear,
            DeathYear: figure.DeathYear,
            DeathCause: figure.DeathCause,
            DeathDetail: figure.DeathDetail,
            Fate: figure.Fate,
            Epithet: figure.Epithet,
            BirthSettlementId: OrNull(figure.BirthSettlementId),
            ResidenceSettlementId: OrNull(figure.ResidenceSettlementId),
            Residences: BuildResidences(figure),
            Origin: figure.Origin,
            Background: BuildBackground(figure.Background),
            Occupation: figure.Occupation,
            Craft: figure.Craft,
            Grades: BuildGrades(figure),
            Disposition: new ExportDisposition(
                figure.Disposition.Values.Aggression,
                figure.Disposition.Values.Expansionism,
                figure.Disposition.Values.Piety,
                figure.Disposition.Values.Tradition,
                figure.Disposition.Values.Mercantile,
                figure.Disposition.Values.Learning,
                figure.Disposition.Centralism,
                figure.Disposition.Independence),
            Titles: titles,
            Service: BuildService(figure),
            Letters: BuildLetters(figure),
            Campaigns: BuildCampaigns(figure),
            Journeys: BuildJourneys(figure),
            Bonds: BuildBonds(figure),
            Memories: BuildMemories(figure, figure.DeathYear ?? world.EndYear),
            Feelings: BuildFeelings(figure, figure.DeathYear ?? world.EndYear),
            Injuries: BuildInjuries(figure),
            Undertakings: BuildUndertakings(figure),
            Disputes: BuildDisputes(figure),
            Affinities: BuildAffinities(figure),
            Betrayals: BuildBetrayals(figure),
            Plots: BuildPlots(figure, plotted),
            Guardianships: BuildGuardianships(figure),
            Mentorships: BuildMentorships(figure),
            Observations: BuildObservations(figure),
            Claims: BuildClaims(figure, world.EndYear),
            MotherId: OrNull(figure.MotherId),
            FatherId: OrNull(figure.FatherId),
            ChildIds: figure.ChildIds.ToArray(),
            SpouseIds: figure.SpouseIds.ToArray(),
            Specialty: figure.Specialty);
    }

    private static IReadOnlyList<ExportCraftStep> BuildGrades(Figure figure)
    {
        var steps = new ExportCraftStep[figure.Grades.Count];
        for (int i = 0; i < figure.Grades.Count; i++)
        {
            CraftStep step = figure.Grades[i];
            steps[i] = new ExportCraftStep(
                step.Grade, OrNull(step.SettlementId), step.Year, step.Claim);
        }

        return steps;
    }

    private static IReadOnlyList<ExportRankStep> BuildService(Figure figure)
    {
        var steps = new ExportRankStep[figure.Service.Count];
        for (int i = 0; i < figure.Service.Count; i++)
        {
            RankStep step = figure.Service[i];
            steps[i] = new ExportRankStep(
                step.Rank, step.Title, step.CivilizationId, step.Year, step.Claim);
        }

        return steps;
    }

    private static IReadOnlyList<ExportLettersStep> BuildLetters(Figure figure)
    {
        var steps = new ExportLettersStep[figure.Letters.Count];
        for (int i = 0; i < figure.Letters.Count; i++)
        {
            LettersStep step = figure.Letters[i];
            steps[i] = new ExportLettersStep(
                step.Rung, step.Title, OrNull(step.HouseId), step.FromYear, step.ToYear ?? figure.DeathYear, step.Cause);
        }

        return steps;
    }

    private static ExportBackground? BuildBackground(FigureBackground? background) =>
        background is null
            ? null
            : new ExportBackground(
                background.IntroducedYear,
                background.OriginSettlementId,
                background.CareerFamily,
                OrNull(background.InstitutionId),
                OrNull(background.SponsorId),
                OrNull(background.MentorId));

    private static List<ExportGuardianship> BuildGuardianships(Figure figure)
    {
        var list = new List<ExportGuardianship>(figure.Guardianships.Count);
        foreach (FigureGuardianship guardianship in figure.Guardianships)
        {
            list.Add(new ExportGuardianship(
                guardianship.GuardianId,
                guardianship.WardId,
                guardianship.StartYear,
                guardianship.EndYear,
                guardianship.End,
                guardianship.CauseKind,
                OrNull(guardianship.CauseEntityId),
                OrNull(guardianship.LocationId)));
        }

        return list;
    }

    private static List<ExportMentorship> BuildMentorships(Figure figure)
    {
        var list = new List<ExportMentorship>(figure.Mentorships.Count);
        foreach (FigureMentorship mentorship in figure.Mentorships)
        {
            list.Add(new ExportMentorship(
                mentorship.MentorId,
                mentorship.ApprenticeId,
                mentorship.StartYear,
                mentorship.CareerFamily,
                OrNull(mentorship.LocationId)));
        }

        return list;
    }

    private static List<ExportCampaign> BuildCampaigns(Figure figure)
    {
        var list = new List<ExportCampaign>(figure.Campaigns.Count);
        foreach (CampaignMemory memory in figure.Campaigns)
        {
            list.Add(new ExportCampaign(
                WarId: memory.WarId,
                BattleId: OrNull(memory.BattleId),
                SideId: memory.SideId,
                Year: memory.Year,
                Role: memory.Role,
                Triumphant: memory.Triumphant,
                Fate: memory.Fate,
                RenownGained: memory.RenownGained,
                Traumatized: memory.Traumatized,
                Deserted: memory.Deserted,
                PromotionYear: memory.PromotionYear));
        }

        return list;
    }

    internal static List<ExportJourney> BuildJourneys(Figure figure)
    {
        var list = new List<ExportJourney>(figure.Journeys.Count);
        foreach (Journey journey in figure.Journeys)
        {
            // Only a genuine multi-hop way earns its place. A direct itinerary's SettlementIds is
            // just [from, to] again, already on every journey, and IsDirect is the same test
            // Itinerary itself uses to tell "a route was found" from "a route worth naming".
            bool multiHop = journey.Itinerary is { IsDirect: false };

            list.Add(new ExportJourney(
                Kind: journey.Kind,
                Year: journey.Year,
                Day: journey.Day,
                FromSettlementId: journey.FromSettlementId,
                ToSettlementId: journey.ToSettlementId,
                ViaId: OrNull(journey.ViaId),
                DurationDays: journey.DurationDays,
                Outcome: journey.Outcome,
                ReturnSettlementId: OrNull(journey.ReturnSettlementId),
                ReturnYear: journey.ReturnYear,
                ReturnDay: journey.ReturnDay,
                RouteIds: multiHop ? journey.Itinerary!.RouteIds : null,
                SettlementIds: multiHop ? journey.Itinerary!.SettlementIds : null));
        }

        return list;
    }

    private static List<ExportBond> BuildBonds(Figure figure)
    {
        var list = new List<ExportBond>(figure.Bonds.Count);
        foreach (FigureBond bond in figure.Bonds)
        {
            list.Add(new ExportBond(
                bond.OtherId,
                KindsOf(bond.Kinds),
                bond.SinceYear,
                bond.LastChangedYear,
                bond.LastCause,
                bond.OriginEventKind,
                OrNull(bond.OriginEntityId),
                OrNull(bond.OriginLocationId),
                bond.LastEventKind,
                OrNull(bond.LastEntityId),
                OrNull(bond.LastLocationId),
                bond.Affection,
                bond.Trust,
                bond.Obligation,
                bond.Fear,
                bond.Grievance,
                BuildEarlier(bond)));
        }

        return list;
    }

    private static List<BondKind> KindsOf(BondKind flags)
    {
        var kinds = new List<BondKind>(BitOperations.PopCount((uint)flags));
        foreach (BondKind kind in BondKinds)
        {
            if (kind != BondKind.None && flags.HasFlag(kind)) kinds.Add(kind);
        }

        return kinds;
    }

    private static readonly BondKind[] BondKinds = Enum.GetValues<BondKind>();

    /// <summary>The bond's past states, or null if it never changed after its first year.</summary>
    private static List<ExportBondState>? BuildEarlier(FigureBond bond)
    {
        if (bond.Earlier.Count == 0) return null;

        var list = new List<ExportBondState>(bond.Earlier.Count);
        foreach (BondState state in bond.Earlier)
        {
            list.Add(new ExportBondState(
                state.Year,
                KindsOf(state.Kinds),
                state.Cause,
                state.EventKind,
                OrNull(state.EntityId),
                OrNullIfZero(state.Affection),
                OrNullIfZero(state.Trust),
                OrNullIfZero(state.Obligation),
                OrNullIfZero(state.Fear),
                OrNullIfZero(state.Grievance)));
        }

        return list;
    }

    private static double? OrNullIfZero(double reading) => reading == 0 ? null : reading;

    private static List<ExportResidence> BuildResidences(Figure figure)
    {
        var list = new List<ExportResidence>(figure.Residences.Count);
        foreach (Residence residence in figure.Residences)
        {
            list.Add(new ExportResidence(
                residence.SettlementId, residence.FromYear, residence.Reason));
        }

        return list;
    }

    private static List<ExportMemory> BuildMemories(Figure figure, int year)
    {
        var list = new List<ExportMemory>(figure.Memories.Count);
        foreach (SalientMemory memory in figure.Memories)
        {
            bool active = LifeStories.IsActive(memory, year);
            if (!active && !LifeStories.IsFormative(memory)) continue;

            list.Add(new ExportMemory(
                memory.Kind,
                memory.Valence,
                memory.Year,
                memory.LastReinforcedYear,
                memory.SourceKind,
                OrNull(memory.AboutId),
                OrNull(memory.LocationId),
                LifeStories.EffectiveIntensity(memory, year),
                active));
        }

        return list;
    }

    private static ExportFeelings BuildFeelings(Figure figure, int year)
    {
        FeelingState feelings = LifeStories.Feelings(figure, year);
        return new ExportFeelings(
            feelings.Grief,
            feelings.Fear,
            feelings.Anger,
            feelings.Pride,
            feelings.Loyalty);
    }

    private static List<ExportInjury> BuildInjuries(Figure figure)
    {
        var list = new List<ExportInjury>(figure.Injuries.Count);
        foreach (FigureInjury injury in figure.Injuries)
        {
            list.Add(new ExportInjury(
                injury.CauseId,
                injury.SourceKind,
                injury.Year,
                injury.Severity,
                injury.RecoveryYear,
                injury.Permanent,
                injury.Detail,
                injury.TravelRestrictedYears?.ToArray(),
                injury.DelayedDepartures?.ToArray()));
        }

        return list;
    }

    /// <summary>
    /// Writes each quarrel from the viewpoint of the page it is going on.
    /// </summary>
    /// <remarks>
    /// The two parties share one object in the engine, so the facts here cannot diverge; what
    /// differs between the two exports is only which id is called the other one.
    /// </remarks>
    /// <summary>The sky's own schedule, so a reader can check the register against it.</summary>
    private static List<ExportApparition> BuildApparitions(
        WorldCosmology cosmology, int startYear, int endYear)
    {
        List<Apparition> returns = Skywatch.Apparitions(cosmology, startYear, endYear);
        var list = new List<ExportApparition>(returns.Count);
        foreach (Apparition seen in returns)
        {
            list.Add(new ExportApparition(seen.CometIndex, seen.Year, seen.Grade));
        }

        return list;
    }

    private static List<ExportObservation> BuildObservations(Figure figure)
    {
        var list = new List<ExportObservation>(figure.Observations.Count);
        foreach (SkyObservation seen in figure.Observations)
        {
            list.Add(new ExportObservation(
                seen.CometIndex,
                seen.Year,
                OrNull(seen.RealmId),
                OrNull(seen.SettlementId),
                seen.PriorYear,
                seen.Interval,
                seen.Grade));
        }

        return list;
    }

    private static List<ExportClaimTransition> BuildClaimTransitions(WorldState world)
    {
        var list = new List<ExportClaimTransition>(world.ClaimTransitions.Count);
        foreach (ClaimTransition change in world.ClaimTransitions)
        {
            list.Add(new ExportClaimTransition(
                change.Claim.ClaimantId,
                change.Claim.ClaimId,
                OrNull(change.RealmId),
                change.Year,
                change.Kind,
                change.Carrier,
                OrNull(change.CarrierId),
                OrNull(change.SettlementId),
                change.Cause));
        }

        return list;
    }

    private static List<ExportClaimStanding> BuildClaimStandings(WorldState world)
    {
        var list = new List<ExportClaimStanding>(world.ClaimStandingChanges.Count);
        foreach (ClaimStandingChange change in world.ClaimStandingChanges)
        {
            list.Add(new ExportClaimStanding(
                change.Claim.ClaimantId,
                change.Claim.ClaimId,
                OrNull(change.RealmId),
                change.Year,
                change.From,
                change.To,
                change.Cause));
        }

        return list;
    }

    private static List<ExportClaim> BuildClaims(Figure figure, int endYear)
    {
        var list = new List<ExportClaim>(figure.Claims.Count);
        foreach (Claim claim in figure.Claims)
        {
            list.Add(new ExportClaim(
                claim.Id,
                claim.Subject.Kind,
                claim.Subject.Index,
                claim.CometIndex,
                claim.Year,
                OrNull(claim.RealmId),
                claim.Register,
                claim.Reading,
                claim.RestsOnYears.ToArray(),
                claim.Quantity,
                claim.IntervalYears,
                claim.PredictedYear,
                claim.Verdict == ClaimVerdict.Standing && claim.PredictedYear > endYear
                    ? ClaimVerdict.Untested
                    : claim.Verdict,
                claim.SettledYear,
                claim.ClaimantSawTheAnswer));
        }

        return list;
    }

    private static List<ExportDispute> BuildDisputes(Figure figure)
    {
        var list = new List<ExportDispute>(figure.Disputes.Count);
        foreach (FigureDispute dispute in figure.Disputes)
        {
            var acts = new List<ExportDisputeAct>(dispute.Acts.Count);
            foreach (DisputeAct act in dispute.Acts)
            {
                acts.Add(new ExportDisputeAct(
                    act.Year,
                    act.SourceKind,
                    act.Stage,
                    OrNull(act.ActorId),
                    act.Detail));
            }

            list.Add(new ExportDispute(
                dispute.Id,
                dispute.Other(figure.Id),
                dispute.OpenerId == figure.Id,
                dispute.Cause,
                dispute.SourceKind,
                OrNull(dispute.SourceEntityId),
                OrNull(dispute.PlaceId),
                dispute.Stage,
                dispute.Outcome,
                dispute.Resolution,
                OrNull(dispute.ArbiterId),
                dispute.StartYear,
                dispute.EndYear,
                dispute.LastActionYear,
                acts));
        }

        return list;
    }

    private static List<ExportAffinity> BuildAffinities(Figure figure)
    {
        var list = new List<ExportAffinity>(figure.Affinities.Count);
        foreach (FigureAffinity affinity in figure.Affinities)
        {
            var acts = new List<ExportAffinityAct>(affinity.Acts.Count);
            foreach (AffinityAct act in affinity.Acts)
            {
                acts.Add(new ExportAffinityAct(
                    act.Year,
                    act.SourceKind,
                    act.Stage,
                    OrNull(act.ActorId),
                    act.Detail));
            }

            list.Add(new ExportAffinity(
                affinity.Id,
                affinity.Other(figure.Id),
                affinity.OpenerId == figure.Id,
                affinity.Origin,
                affinity.SourceKind,
                OrNull(affinity.SourceEntityId),
                OrNull(affinity.PlaceId),
                affinity.Stage,
                affinity.Outcome,
                affinity.Resolution,
                OrNull(affinity.BetrayerId),
                affinity.StartYear,
                affinity.EndYear,
                affinity.LastActionYear,
                acts));
        }

        return list;
    }

    /// <summary>
    /// Every time this person turned on somebody, or was turned on, from their own side.
    /// </summary>
    /// <remarks>
    /// Both ties in one list, in the order they happened, which is the order the shared record was
    /// appended to both lives. A friendship's betrayal appears here and on the closed
    /// <see cref="ExportAffinity"/> as well; that is not a duplicate to reconcile, it is the ending
    /// named in one place and the episode in the other.
    /// </remarks>
    private static List<ExportBetrayal> BuildBetrayals(Figure figure)
    {
        var list = new List<ExportBetrayal>(figure.Betrayals.Count);
        foreach (FigureBetrayal betrayal in figure.Betrayals)
        {
            list.Add(new ExportBetrayal(
                betrayal.Id,
                betrayal.BetrayerId,
                betrayal.BetrayedId,
                betrayal.Other(figure.Id),
                betrayal.BetrayerId == figure.Id,
                betrayal.Tie,
                betrayal.Cause,
                betrayal.SourceKind,
                OrNull(betrayal.PlaceId),
                betrayal.Year));
        }

        return list;
    }

    /// <summary>
    /// Every conspiracy this person knew about, from their own side.
    /// </summary>
    /// <remarks>
    /// The retrospective truth, including the years it was secret. What a consumer must not do is
    /// present a secret act as contemporary knowledge, which is what
    /// <see cref="ExportPlot.PublicYear"/> and <see cref="ExportPlotAct.Known"/> are for.
    /// </remarks>
    private static List<ExportPlot> BuildPlots(Figure figure, ILookup<EntityId, FigurePlot> plotted)
    {
        var plots = new List<FigurePlot>(figure.Plots);

        // A target learns a plot only when the world does. Keep the shared engine record off the
        // target while it is secret, then derive the revealed viewpoint at export rather than
        // mutating a list whose meaning is "plots this person knowingly joined".
        foreach (FigurePlot plot in plotted[figure.Id])
        {
            if (!plots.Contains(plot)) plots.Add(plot);
        }

        plots.Sort((left, right) =>
        {
            int byYear = left.StartYear.CompareTo(right.StartYear);
            if (byYear != 0) return byYear;
            int byLeader = left.LeaderId.CompareTo(right.LeaderId);
            return byLeader != 0 ? byLeader : left.Id.CompareTo(right.Id);
        });

        var list = new List<ExportPlot>(plots.Count);
        foreach (FigurePlot plot in plots)
        {
            var members = new List<ExportPlotMember>(plot.Members.Count);
            foreach (PlotMember member in plot.Members)
            {
                members.Add(new ExportPlotMember(
                    member.FigureId, member.JoinedYear, member.Tie, member.Witting));
            }

            var acts = new List<ExportPlotAct>(plot.Acts.Count);
            foreach (PlotAct act in plot.Acts)
            {
                acts.Add(new ExportPlotAct(
                    act.Year,
                    act.SourceKind,
                    act.Phase,
                    OrNull(act.ActorId),
                    act.Detail,
                    act.Known));
            }

            list.Add(new ExportPlot(
                plot.Id,
                plot.LeaderId,
                plot.TargetId,
                OrNull(plot.RealmId),
                plot.LeaderId == figure.Id
                    ? PlotViewpoint.Leader
                    : plot.TargetId == figure.Id
                        ? PlotViewpoint.Target
                        : PlotViewpoint.Member,
                plot.Objective,
                plot.Cause,
                plot.SourceKind,
                OrNull(plot.SourceEntityId),
                OrNull(plot.PlaceId),
                plot.Phase,
                plot.Outcome,
                plot.Resolution,
                OrNull(plot.BetrayerId),
                plot.StartYear,
                plot.EndYear,
                plot.PublicYear,
                plot.Progress,
                plot.RequiredProgress,
                plot.Secrecy,
                plot.Suspicion,
                plot.Access,
                members,
                acts));
        }

        return list;
    }

    private static List<ExportUndertaking> BuildUndertakings(Figure figure)
    {
        var list = new List<ExportUndertaking>(figure.Undertakings.Count);
        foreach (FigureUndertaking undertaking in figure.Undertakings)
        {
            var steps = new List<ExportUndertakingStep>(undertaking.Steps.Count);
            foreach (UndertakingStep step in undertaking.Steps)
            {
                steps.Add(new ExportUndertakingStep(
                    step.Year,
                    step.SourceKind,
                    OrNull(step.PlaceId),
                    OrNull(step.SubjectId),
                    step.Outcome,
                    step.Leg,
                    OrNull(step.LeadId)));
            }

            list.Add(new ExportUndertaking(
                undertaking.Id,
                undertaking.Kind,
                undertaking.State,
                undertaking.StartYear,
                undertaking.EndYear,
                undertaking.Outcome,
                undertaking.Objective,
                OrNull(undertaking.TargetId),
                OrNull(undertaking.DestinationId),
                OrNull(undertaking.ViaId),
                undertaking.Progress,
                undertaking.RequiredProgress,
                undertaking.Motive,
                OrNull(undertaking.MotiveEntityId),
                undertaking.MotiveSourceKind,
                undertaking.DeadlineYear,
                undertaking.LastProgressYear,
                OrNull(undertaking.SponsorId),
                undertaking.RequiredOffice,
                undertaking.ParticipantIds.ToArray(),
                steps,
                OrNull(undertaking.ProductId)));
        }

        return list;
    }

    /// <summary>One chronicle entry as the export writes it.</summary>
    public static ExportEvent BuildEvent(HistoryEvent entry) => new(
        Id: entry.Id,
        Year: entry.Year,
        Day: entry.Day,
        Kind: entry.Kind,
        Significance: entry.Significance,
        Subject: OrNull(entry.Subject),
        Object: OrNull(entry.Object),
        Location: OrNull(entry.Location),
        Extra: entry.Extra is null ? null : new List<EntityId>(entry.Extra),
        Data: entry.Data is null ? null : ToDictionary(entry.Data));

    private static IReadOnlyList<TRow> Rows<TSource, TRow>(
        IReadOnlyList<TSource> source, Func<TSource, TRow> build, bool streamed)
    {
        var rows = new ProjectedRows<TSource, TRow>(source, build);
        return streamed ? rows : new List<TRow>(rows);
    }

    /// <summary>Rows built when they are asked for and kept by nobody.</summary>
    private sealed class ProjectedRows<TSource, TRow> : IReadOnlyList<TRow>
    {
        private readonly IReadOnlyList<TSource> _source;
        private readonly Func<TSource, TRow> _build;

        public ProjectedRows(IReadOnlyList<TSource> source, Func<TSource, TRow> build)
        {
            _source = source;
            _build = build;
        }

        public int Count => _source.Count;

        public TRow this[int index] => _build(_source[index]);

        public IEnumerator<TRow> GetEnumerator()
        {
            for (int i = 0; i < _source.Count; i++) yield return _build(_source[i]);
        }

        IEnumerator IEnumerable.GetEnumerator() => GetEnumerator();
    }

    /// <summary>
    /// The yearly series, as the run sampled them.
    /// </summary>
    /// <remarks>
    /// Counts are exported whole and dials to three decimals. The rounding is what keeps this
    /// affordable: a realm's eleven tracks and a settlement's five across three centuries are a
    /// few kilobytes at three decimals and roughly three times that at full double precision, for
    /// a difference no chart can draw and no reader can see.
    /// </remarks>
    private static IReadOnlyList<ExportSeries> BuildSeries(WorldState world)
    {
        var series = new List<ExportSeries>(world.Series.All.Count);

        foreach (SeriesLog.Series track in world.Series.All)
        {
            int decimals = track.Measure.Unit == MeasureUnit.Count ? 0 : 3;

            var values = new double[track.Values.Count];
            for (int i = 0; i < values.Length; i++)
            {
                values[i] = Math.Round(track.Values[i], decimals);
            }

            series.Add(new ExportSeries(
                Entity: track.Entity,
                Metric: track.Measure.Name,
                Group: track.Measure.Group,
                Unit: track.Measure.Unit.ToString(),
                FromYear: track.FromYear,
                Values: values));
        }

        return series;
    }

    private static EntityId? OrNull(EntityId id) => id.IsNone ? null : id;

    private static ExportFortunes Snapshot(RealmFortunes fortunes) => new(
        fortunes.Weariness,
        fortunes.Calamity,
        fortunes.Triumph,
        fortunes.Grievance);

    private static SortedDictionary<string, string> ToDictionary(DetMap<string, string> map)
    {
        var result = new SortedDictionary<string, string>(StringComparer.Ordinal);
        foreach (KeyValuePair<string, string> pair in map)
        {
            result[pair.Key] = pair.Value;
        }

        return result;
    }
}
