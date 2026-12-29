using System.Globalization;
using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Naming;
using HistoryEngine.Peoples;
using HistoryEngine.Systems;
using HistoryEngine.Terrain;

namespace HistoryEngine.World;

/// <summary>
/// Builds the year-zero world: terrain, regions, founding cultures and their capitals.
/// </summary>
/// <remarks>
/// Founding placement is where the three-tier terrain access pattern is exercised end to end,
/// and it is worth reading as the worked example the rest of the simulation should imitate:
///
/// <list type="number">
///   <item><description>Every region already carries a habitability score computed from the
///   interpolated lattice, so ranking the entire world costs <b>zero samples</b>.</description></item>
///   <item><description>Only the handful of regions actually chosen get
///   <see cref="TerrainAtlas.RefinedPoints"/>, a bounded burst of real sampling — a few dozen
///   points each, once, at world creation.</description></item>
///   <item><description>The winning coordinate is then sampled exactly and memoised, because
///   it becomes a permanent part of the record.</description></item>
/// </list>
///
/// <para>The naive version — score every candidate coordinate in the world at full fidelity —
/// produces an almost identical result here and would take hours against Vintage Story's
/// sampler.</para>
/// </remarks>
public static class WorldBuilder
{
    /// <summary>Minimum habitability for a region to be considered as a homeland.</summary>
    private const double MinFoundingHabitability = 0.25;

    /// <summary>Regions of one harsh country before a people is said to come from it.</summary>
    private const int CountryEnough = 12;

    /// <summary>Candidate capital sites evaluated per axis within the chosen region.</summary>
    private const int SitesPerAxis = 8;

    public static WorldState Create(
        WorldConfig config,
        ITerrainSampler? sampler = null,
        INameGenerator? names = null,
        PeoplePack? peoples = null)
    {
        config.Validate();

        if (config.PeoplesSource != (peoples?.Provenance ?? string.Empty))
        {
            throw new InvalidOperationException(
                "The config does not describe the peoples it was given. Use WorldConfig.WithPeoples.");
        }

        if (config.EarlyCenturies && peoples?.Before is null)
        {
            throw new InvalidOperationException(
                "The early centuries follow the populations a history starts from. They need a pack of peoples with 'origins'.");
        }

        sampler ??= new ProceduralTerrainSampler(
            config.Seed, config.Bounds, config.Terrain, config.EastWestPeriodic);
        (sampler as RasterTerrainSampler)?.RequireTopology(config.EastWestPeriodic);

        var atlas = new TerrainAtlas(
            sampler,
            config.TerrainStride,
            config.HydrologyStride,
            config.EastWestPeriodic);

        var world = new WorldState(
            config,
            atlas,
            new Pcg32(config.Seed),
            names ?? new MarkovNameGenerator(config.Seed));

        RegionGrid.Build(atlas, config.RegionSize, world.Regions);
        if (config.Prehistory is null) RequireLand(world);

        CosmicChronology time = world.Flavour.Cosmology.Chronology;

        world.Chronicle.Record(
            config.StartYear,
            EventKind.WorldCreated,
            EntityId.None,
            data: Chronicle.Data(
                ("name", world.Flavour.Name),
                ("kind", world.Flavour.Kind.ToString()),
                ("designation", world.Flavour.Designation),
                ("universeAgeGyr", time.UniverseAgeGyr.ToString("F1", CultureInfo.InvariantCulture)),
                ("galaxyAgeGyr", time.GalaxyFormationLookbackGyr.ToString("F1", CultureInfo.InvariantCulture)),
                ("starAgeGyr", time.StarFormationLookbackGyr.ToString("F2", CultureInfo.InvariantCulture)),
                ("worldAgeGyr", time.WorldFormationLookbackGyr.ToString("F2", CultureInfo.InvariantCulture)),
                ("stellarEnrichmentGyr", time.PriorStellarEnrichmentGyr.ToString("F1", CultureInfo.InvariantCulture)),
                ("worldFormationDelayMyr", time.WorldFormationDelayMyr.ToString("F0", CultureInfo.InvariantCulture)),
                ("starRemainingGyr", time.MainSequenceRemainingGyr.ToString("F1", CultureInfo.InvariantCulture)),
                ("starNextStage", time.NextStageLabel),
                ("stellarFuture", time.StellarFuture)));

        if (peoples is not null)
        {
            if (config.Prehistory is not null)
            {
                throw new InvalidOperationException(
                    "A world is opened by a Stone Age census or by authored peoples, not by both.");
            }

            world.Peoples = AuthoredFounding.Plan(world, peoples);
            world.History = HistoryLock.For(world, peoples);
            world.History?.Know(world.Peoples);
            world.Peoples.Open(world, config.StartYear);
        }

        if (config.Prehistory is { } census)
        {
            census.Populate(world);
            // Year zero is an opening observation, outside the requested annual ticks.
            Systems.Simulator.Observe(world, 0);
            world.Now = Stamp.Opening(1);
        }
        else FoundInitialCivilizations(world);
        return world;
    }

    private static void FoundInitialCivilizations(WorldState world)
    {
        WorldConfig config = world.Config;
        List<Region> spokenFor = world.Peoples?.Homelands() ?? new List<Region>();
        int wanted = config.InitialCivilizations - (world.Peoples?.Pack.Peoples.Count ?? 0);
        if (wanted <= 0) return;

        List<Region> homelands = ChooseHomelands(world, wanted, spokenFor);

        // A homeland that turns out to be under water is struck off and the choice made again.
        while (true)
        {
            List<Region> drowned = homelands
                .Where(r => IsDrowned(world, r)).ToList();
            if (drowned.Count == 0) break;

            foreach (Region region in drowned) region.FoundUnderWater(world.Terrain);
            homelands = ChooseHomelands(world, wanted, spokenFor);
        }

        // Fewer than asked is a world that is wet or cold, and the CLI says so. None at all is a
        // world that would simulate every year of an empty planet and report it as a history.
        if (homelands.Count == 0)
        {
            int land = world.Regions.Count(r => r.IsLand);
            throw new UninhabitableWorldException(
                $"{Describe(config)} raised {land} land region{(land == 1 ? "" : "s")} of " +
                $"{world.Regions.Count}, and none is habitable enough to found a civilization on. " +
                Advice(config));
        }

        for (int i = 0; i < homelands.Count; i++)
        {
            FoundCivilization(world, homelands[i], config.StartYear);
        }
    }

    /// <summary>Whether a close look at a homeland finds nowhere dry to stand a capital.</summary>
    internal static bool IsDrowned(WorldState world, Region homeland) =>
        SiteSelection.Best(world, homeland, SitesPerAxis) is null;

    /// <summary>A world with no region above water is not a planet anyone can have a history on (#350).</summary>
    /// <remarks>
    /// The noise backend lowers its own sea before it gets here, so this is reached by a raster set
    /// drawn all ocean, or by a world too small for any region to be mostly land.
    /// </remarks>
    private static void RequireLand(WorldState world)
    {
        foreach (Region region in world.Regions)
        {
            if (region.IsLand) return;
        }

        throw new UninhabitableWorldException(
            $"{Describe(world.Config)} has no land: all {world.Regions.Count} of its regions are " +
            $"under water. {Advice(world.Config)}");
    }

    private static string Describe(WorldConfig config) =>
        config.TerrainSource.Length == 0
            ? $"Seed {config.Seed.ToString(CultureInfo.InvariantCulture)}"
            : $"The terrain {config.TerrainSource}";

    private static string Advice(WorldConfig config) =>
        config.TerrainSource.Length == 0
            ? "Try another seed or a larger world."
            : "Check the raster set's heights against its sea level.";

    /// <summary>
    /// Picks well-separated, habitable regions as founding homelands. Costs no terrain samples.
    /// </summary>
    private static List<Region> ChooseHomelands(WorldState world, int wanted, List<Region> spokenFor)
    {
        var candidates = new List<Region>();
        foreach (Region region in world.Regions)
        {
            if (region.IsLand && region.Habitability >= MinFoundingHabitability && world.IsOpen(region))
            {
                candidates.Add(region);
            }
        }

        // Best land first. Region id breaks ties so the sort is a total order — List.Sort is
        // unstable, so equal scores would otherwise order unpredictably.
        candidates.Sort((a, b) =>
        {
            int byScore = b.Habitability.CompareTo(a.Habitability);
            return byScore != 0 ? byScore : a.Id.CompareTo(b.Id);
        });

        List<Region> chosen = Spread(world, candidates, wanted, r => new Point2(r.CenterX, r.CenterZ), spokenFor);
        if (world.Config.Features.HasFlag(WorldFeatures.Nomads)) Harden(world, chosen, spokenFor);
        return chosen;
    }

    /// <summary>
    /// With <see cref="WorldFeatures.Nomads"/>, gives up to a third of the homelands to the desert, the tundra and the steppe, where the
    /// map has enough of them and nobody was going to start there.
    /// </summary>
    private static void Harden(WorldState world, List<Region> chosen, List<Region> spokenFor)
    {
        // The best homelands are first, so those given up are the poorest.
        int most = (chosen.Count + 1) / 3, at = chosen.Count - 1;
        foreach (Biome biome in new[] { Biome.Desert, Biome.Tundra, Biome.Steppe })
        {
            if (most == 0) return;
            if (chosen.Exists(region => region.Biome == biome)) continue;
            List<Region> land = world.Regions
                .Where(region => region.IsLand && region.Biome == biome && region.Habitability > 0.0 && world.IsOpen(region))
                .OrderByDescending(region => region.Habitability + (biome == Biome.Desert ? region.RiverAccess : 0.0))
                .ThenBy(region => region.Id)
                .ToList();
            if (land.Count < CountryEnough) continue;

            List<Region> kept = chosen.Where((_, i) => i != at).Concat(spokenFor).ToList();
            List<Region> found = Spread(world, land, 1, region => new Point2(region.CenterX, region.CenterZ), kept);
            if (found.Count == 0) continue;
            chosen[at--] = found[0];
            most--;
        }
    }

    /// <summary>
    /// Takes the best of <paramref name="ranked"/> that stand well apart, so that realms have room
    /// to expand into and eventually meet.
    /// </summary>
    /// <remarks>
    /// Relaxes the constraint rather than fail if the world is too cramped or too wet, so it
    /// returns fewer than asked only when there are fewer candidates.
    /// </remarks>
    /// <param name="spokenFor">Places already taken: they count for distance, and are left out of the answer.</param>
    internal static List<T> Spread<T>(
        WorldState world, IReadOnlyList<T> ranked, int wanted, Func<T, Point2> at, IReadOnlyList<T>? spokenFor = null)
    {
        spokenFor ??= Array.Empty<T>();
        double separation = world.Config.WorldSize / (DetMath.Sqrt(wanted + spokenFor.Count) * 2.2);

        for (int attempt = 0; attempt < 8; attempt++)
        {
            List<T> chosen = GreedyPick(world, ranked, wanted, separation, at, spokenFor);
            if (chosen.Count >= wanted || separation < 1.0)
            {
                return chosen;
            }

            separation *= 0.7;
        }

        return GreedyPick(world, ranked, wanted, 0.0, at, spokenFor);
    }

    private static List<T> GreedyPick<T>(
        WorldState world, IReadOnlyList<T> ranked, int wanted, double separation, Func<T, Point2> at,
        IReadOnlyList<T> spokenFor)
    {
        var chosen = new List<T>(spokenFor);
        wanted += spokenFor.Count;
        double minSquared = separation * separation;

        foreach (T candidate in ranked)
        {
            if (chosen.Count >= wanted) break;

            Point2 here = at(candidate);
            bool tooClose = false;
            foreach (T other in chosen)
            {
                Point2 there = at(other);
                if (world.DistanceSquared(here.X, here.Z, there.X, there.Z) < minSquared)
                {
                    tooClose = true;
                    break;
                }
            }

            if (!tooClose) chosen.Add(candidate);
        }

        chosen.RemoveRange(0, spokenFor.Count);
        return chosen;
    }

    /// <summary>Founds a people in its homeland, as its author wrote it where one did.</summary>
    /// <remarks>
    /// Everything is rolled first and overridden after, authored or not, so that writing down one
    /// field of a people does not reshuffle the fields left to chance.
    /// </remarks>
    /// <param name="bent">What to hold a people nobody wrote to.</param>
    internal static Civilization FoundCivilization(
        WorldState world, Region homeland, int year, AuthoredPeople? people = null, AuthoredValues? bent = null)
    {
        // One fork per civilization, keyed on the homeland region, so founding order cannot
        // shift any civilization's rolled traits.
        IRng rng = world.Root.Fork("worldgen.found", homeland.Id.ToDiscriminator());

        EntityId cultureId = world.Cultures.NextId;
        ulong languageSeed = world.Names.LanguageSeedFor(cultureId);
        if (people is not null) (world.Names as MarkovNameGenerator)?.Teach(languageSeed, people);

        CultureValues values = CultureValues.Roll(rng);
        var government = (GovernmentForm)rng.NextInt(Enum.GetValues(typeof(GovernmentForm)).Length);

        var culture = new Culture(
            cultureId,
            people?.Name ?? world.Names.ForCulture(cultureId),
            languageSeed,
            values: (people?.Values ?? bent)?.Over(values) ?? values,
            government: people?.Government ?? government,
            succession: people?.Succession,
            titles: people?.Titles,
            termYears: people?.TermYears,
            climates: people?.Homeland?.Biomes);
        world.Cultures.Add(culture);

        EntityId civId = world.Civilizations.NextId;
        var civilization = new Civilization(
            civId,
            cultureId,
            people?.Name ?? world.Names.ForCivilization(civId, culture),
            year)
        {
            // The founding year runs before the first tick, so the crown system has not settled
            // anything yet. A realm founded this morning is governed by its people and nothing else.
            EffectiveValues = culture.Values,

            // The baseline the drift system moves from here on. A world's founding realms start as
            // their culture; the centuries are what pull them apart.
            BaseValues = culture.Values,
        };
        world.Civilizations.Add(civilization);

        SiteChoice site = SiteSelection.Best(world, homeland, SitesPerAxis)
            ?? throw new InvalidOperationException($"{homeland.Id} has no dry ground to found on.");
        Settlement capital = FoundSettlement(
            world, civilization, culture, homeland, site, year, population: 120, rng);

        capital.IsCapital = true;
        civilization.CapitalId = capital.Id;

        // Some of the first seats already know how to work gold (#256), and are where it spreads from.
        Practices.Root(world, capital, year);

        homeland.Owner = civId;
        civilization.TerritoryRegionIds.Add(homeland.Id);

        world.Chronicle.Record(
            year, EventKind.CivilizationFounded, civId, location: capital.Id);

        // The homeland is claimed like any other region. Recording it means every acre a realm
        // ever held entered the chronicle by an event, so territory at any year can be replayed
        // from the log rather than inferred from where a realm happened to put its first town.
        // Routine: ownership is the fact; "extended its reach" is not history worth a spine line.
        world.Chronicle.Record(
            year, EventKind.RegionClaimed, homeland.Id, obj: civId,
            significance: Significance.Routine);

        Role? role = people is null ? null : world.History?.Casting.Founder(world, people, year);
        Figure founder = Houses.FoundDynasty(world, civilization, culture, year, rng, role);
        if (role is not null) world.History!.Casting.Take(world, role, founder, year);
        Houses.Enthrone(world, civilization, culture, founder, year, "by the founding of the realm");

        if (people?.Faith is { } faith)
        {
            ReligionSystem.FoundAuthored(world, civilization, capital, culture, faith, year, rng);
        }

        return civilization;
    }

    /// <summary>Creates a settlement, wires it to its civilization, and records the founding.</summary>
    /// <param name="from">
    /// The settlement the party came out of, where one did. A capital founded at the beginning of
    /// the world came from nowhere, and says so by leaving this null.
    /// </param>
    /// <param name="leader">Whoever led them out, where the court could spare somebody.</param>
    public static Settlement FoundSettlement(
        WorldState world,
        Civilization civilization,
        Culture culture,
        Region region,
        SiteChoice site,
        int year,
        int population,
        IRng rng,
        Settlement? from = null,
        Figure? leader = null,
        string? name = null)
    {
        EntityId id = world.Settlements.NextId;

        var settlement = new Settlement(
            id,
            civilization.Id,
            region.Id,
            name ?? world.Names.ForSettlement(id, culture),
            site.At.X,
            site.At.Z,
            year,
            population)
        {
            FoundedBy = civilization.Id,
            PeakPopulation = population,
            Site = site.Character,
        };

        world.Settlements.Add(settlement);
        civilization.SettlementIds.Add(id);

        var data = new DetMap<string, string>();
        bool inherited = world.Config.Prehistory is not null && year == world.StartYear;
        if (inherited)
        {
            data[Narration.VoiceDataKey] = "inherited";
            data["people"] = population.ToString(CultureInfo.InvariantCulture);
        }
        if (from is not null)
        {
            data["settlers"] = population.ToString(CultureInfo.InvariantCulture);
            data["from"] = from.Name;
        }

        // Read off the character rather than passed in beside it, because the character is already
        // the answer: a site is recorded as a mine when the party sent for ore found ore, and a
        // party that went for ore and settled on ordinary ground has nothing to claim about why.
        string? purpose = SiteCharacters.Purpose(site.Character);
        if (purpose is not null) data["purpose"] = purpose;

        // And who went to do it. A founding party carries the crafts its purpose cannot do without
        // (#253) — a mine camp brings its smiths and colliers — so the chronicle says what the
        // place's first century started with, and a reader can see it before the trade is chosen.
        string? crafts = CarriedCrafts(site.Character);
        if (!inherited && crafts is not null) data["crafts"] = crafts;

        world.Chronicle.Record(
            year,
            EventKind.SettlementFounded,
            id,
            obj: civilization.Id,
            location: region.Id,
            extra: leader is null ? null : new[] { leader.Id },
            data: data.Count == 0 ? null : data);

        // The leader of the party governs what they founded, whatever its size. The office is
        // normally reserved for towns, and a colony of seventy is not one — but somebody led these
        // people here, and they are who a chronicle names when it writes about the place. When
        // they die the colony is left to itself until it grows enough to warrant a court
        // appointment, which is the honest shape of how a frontier settlement is administered.
        if (leader is not null)
        {
            Offices.Grant(
                world,
                civilization,
                culture,
                leader,
                OfficeKind.Governor,
                settlement.Id,
                EntityId.None,
                "by the founding of the town",
                year);
        }

        return settlement;
    }

    /// <summary>"smiths and colliers": the companies a party sent for this purpose carries.</summary>
    private static string? CarriedCrafts(SiteCharacter character)
    {
        Craft[] crafts = Specializations.RequiredCrafts(SiteCharacters.Intended(character));
        if (crafts.Length == 0) return null;

        var names = new List<string>(crafts.Length);
        foreach (Craft craft in crafts) names.Add(Crafts.Company(craft).ToLowerInvariant());

        return names.Count == 1
            ? names[0]
            : string.Join(", ", names.Take(names.Count - 1)) + " and " + names[^1];
    }
}
