using System.Globalization;
using HistoryEngine;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Naming;
using HistoryEngine.Serialization;
using HistoryEngine.Terrain;
using HistoryEngine.World;

namespace HistoryEngine.Cli;

internal static class Program
{
    private static int Main(string[] args)
    {
        try
        {
            if (args.Length > 0 && (args[0] == "--help" || args[0] == "-h" || args[0] == "help"))
            {
                PrintUsage();
                return 0;
            }

            var options = CliOptions.Parse(args);
            if (options.Birth)
            {
                Console.WriteLine(WorldExporter.BirthJson(options.Seed));
                return 0;
            }

            return Generate(options);
        }
        catch (CliException ex)
        {
            Console.Error.WriteLine($"error: {ex.Message}");
            Console.Error.WriteLine();
            PrintUsage();
            return 2;
        }
        catch (Exception ex)
        {
            Console.Error.WriteLine($"error: {ex.Message}");
            return 1;
        }
    }

    private static int Generate(CliOptions options)
    {
        var progress = new ProgressReporter(options.Controlled);
        HistoryRun run;
        bool resumed = false;

        if (options.Continue is not null)
        {
            if (options.EmitTerrain is not null)
            {
                throw new CliException("'--continue' carries a history on; '--emit-terrain' simulates none");
            }

            run = ContinueRun(ref options, progress, out resumed);
        }
        else
        {
            WorldConfig config = ConfigFrom(options);
            if (options.EmitTerrain is not null) return EmitTerrain(config, options);

            RasterTerrainSampler? raster = LoadTerrain(options);

            // Records both the extent the rasters cover and their content digest, so the
            // exported config hash identifies the terrain this history was run over.
            if (raster is not null) config = config.WithTerrain(raster);

            if (options.Prehistory is not null)
            {
                if (raster is null) throw new CliException("--prehistory requires --terrain");
                config = config.WithPrehistory(new StoneAgeCensus(File.ReadAllText(options.Prehistory)));
            }

            run = Simulate(config, raster, options, progress);
        }

        if (options.FingerprintOnly)
        {
            // Nothing but the digest on stdout, so the output can be redirected straight into the
            // golden file that GoldenExportTests pins.
            Console.WriteLine(WorldExporter.Fingerprint(run.ToStreamedExport()));
            return 0;
        }

        string? directory = Path.GetDirectoryName(Path.GetFullPath(options.Output));
        if (!string.IsNullOrEmpty(directory)) Directory.CreateDirectory(directory);

        progress.Saving(0);
        WorldExport export = run.ToStreamedExport();
        WrittenFile written = WorldFile.Write(options.Output, export, options.Pretty, progress.Saving);

        // After the world, so an interruption between the two leaves an older state that is
        // refused for not matching, never a world that seems to have a state and does not.
        string statePath = WorldStateFile.PathFor(options.Output);
        long stateBytes = 0;
        if (options.KeepState) stateBytes = run.SaveState(options.Output);
        else File.Delete(statePath);

        progress.Saved(run.World, resumed);

        PrintSummary(run, export, written, options.Output);
        if (stateBytes > 0)
        {
            Console.WriteLine($"  to continue    {statePath} ({stateBytes / 1024.0 / 1024.0:F2} MB)");
        }

        if (options.SampleEvents > 0) PrintSampleEvents(run, options.SampleEvents);

        return 0;
    }

    private static WorldConfig ConfigFrom(CliOptions options) => new()
    {
        Seed = options.Seed,
        Years = options.Years,
        WorldSize = options.WorldSize,
        EastWestPeriodic = options.EastWestPeriodic,
        InitialCivilizations = options.Civilizations,
        MapRasterResolution = options.RasterResolution,
    };

    private static RasterTerrainSampler? LoadTerrain(CliOptions options)
    {
        if (options.Terrain is null) return null;

        RasterTerrainSampler raster = RasterTerrainSampler.Load(options.Terrain);
        if (options.SizeGiven && options.WorldSize != raster.Bounds.Width)
        {
            Console.Error.WriteLine(
                $"note: --size {options.WorldSize} ignored; the raster set covers " +
                $"{raster.Bounds.Width} units.");
        }

        return raster;
    }

    private static HistoryRun Simulate(
        WorldConfig config, RasterTerrainSampler? raster, CliOptions options, ProgressReporter progress)
    {
        if (!options.FingerprintOnly)
        {
            var flavour = WorldFlavour.From(config.Seed, new MarkovNameGenerator(config.Seed));
            Console.WriteLine(
                $"Generating {flavour.Designation} — {config.Years} years, seed {config.Seed}, config {config.ConfigHash}");
            Console.WriteLine("Raising terrain and seating civilizations...");
            Console.Out.Flush();
            progress.Phase("terrain");
        }

        return HistoryRun.Execute(config, raster, Observer(options, progress));
    }

    private static Func<WorldState, bool> Observer(CliOptions options, ProgressReporter progress) =>
        options.FingerprintOnly ? _ => true : progress.Year;

    /// <summary>
    /// Carries a saved world on, or runs its seed again from the first year if it cannot be.
    /// </summary>
    /// <remarks>
    /// Running the seed again under a different engine can tell the early years differently, so
    /// that is never written over the world it was asked to continue. It needs a destination of
    /// its own.
    /// </remarks>
    private static HistoryRun ContinueRun(
        ref CliOptions options, ProgressReporter progress, out bool resumed)
    {
        string source = options.Continue!;
        if (!File.Exists(source)) throw new CliException($"there is no world at '{source}'");
        if (!options.YearsGiven) throw new CliException("'--continue' needs '--years', the length to reach");

        bool inPlace = !options.OutputGiven
            || Path.GetFullPath(options.Output) == Path.GetFullPath(source);
        options = options with { Output = inPlace ? source : options.Output };

        try
        {
            if (!options.FingerprintOnly)
            {
                Console.WriteLine($"Continuing {Path.GetFileName(source)} to year {options.Years}...");
                Console.Out.Flush();
            }

            progress.Phase("restoring");
            HistoryRun run = HistoryRun.Continue(source, options.Years, Observer(options, progress));
            resumed = true;
            return run;
        }
        catch (ArgumentOutOfRangeException ex)
        {
            throw new CliException(ex.Message.Split(" (Parameter")[0]);
        }
        catch (StateUnavailableException ex) when (!inPlace)
        {
            Console.WriteLine($"note: {ex.Message}; running the seed again from the first year.");
            resumed = false;
            WorldConfig config = ExportGenerationRecipe.ReadConfig(source) with { Years = options.Years };
            return Simulate(config, null, options, progress);
        }
        catch (StateUnavailableException ex)
        {
            throw new CliException(
                $"cannot continue this world: {ex.Message}. Give '--out' another path to run its " +
                "seed again from the first year.");
        }
    }

    /// <summary>
    /// Bakes the configured world out as a raster set and simulates nothing.
    /// </summary>
    /// <remarks>
    /// The other half of the Phase 2 route. <c>--terrain</c> reads rasters some other generator
    /// produced; this writes a set from Phase 1's own noise world, which gives anyone wiring up a
    /// real generator a reference manifest to compare theirs against, and gives the test suite a
    /// world it can reach by two entirely different paths.
    /// </remarks>
    private static int EmitTerrain(WorldConfig config, CliOptions options)
    {
        config.Validate();

        var sampler = new ProceduralTerrainSampler(
            config.Seed, config.Bounds, config.Terrain, config.EastWestPeriodic);
        string manifest = TerrainRasterBake.Write(sampler, options.EmitTerrain!, options.TerrainResolution);

        int perAxis = options.TerrainResolution;

        Console.WriteLine(
            $"Baked seed {config.Seed} at {perAxis}x{perAxis} " +
            $"({config.WorldSize / (double)perAxis:F1} units per pixel)");
        Console.WriteLine($"  written  {manifest}");
        Console.WriteLine();
        Console.WriteLine($"Run a history over it with:  historia-extera --terrain {manifest}");

        return 0;
    }

    private static void PrintSummary(
        HistoryRun run, WorldExport export, WrittenFile written, string path)
    {
        WorldState world = run.World;

        int activeCivs = 0;
        int fallenCivs = 0;
        foreach (Civilization civilization in world.Civilizations)
        {
            if (civilization.IsActive) activeCivs++;
            else fallenCivs++;
        }

        int activeSettlements = 0;
        int abandoned = 0;
        int cities = 0;
        foreach (Settlement settlement in world.Settlements)
        {
            if (settlement.IsActive)
            {
                activeSettlements++;
                if (settlement.Tier == SettlementTier.City) cities++;
            }
            else
            {
                abandoned++;
            }
        }

        int living = 0;
        foreach (Figure figure in world.Figures)
        {
            if (figure.IsAlive) living++;
        }

        int standingHouses = 0;
        int extinctHouses = 0;
        foreach (Dynasty house in world.Dynasties)
        {
            if (house.IsExtinct) extinctHouses++;
            else standingHouses++;
        }

        int activeRoutes = 0;
        foreach (TradeRoute route in world.TradeRoutes)
        {
            if (route.IsActive) activeRoutes++;
        }

        ExportSampleStats sampling = export.Meta.TerrainSampling;

        Console.WriteLine();
        Console.WriteLine("── World ────────────────────────────────");
        Console.WriteLine($"  name           {world.Flavour.Designation}");
        Console.WriteLine($"  seed           {world.Config.Seed}");
        Console.WriteLine(
            $"  kind           {(world.Flavour.Kind == WorldKind.Moon ? "moon" : "planet")}");

        Console.WriteLine();
        Console.WriteLine("── Terrain ──────────────────────────────");
        Console.WriteLine($"  backend        {Backend(world.Config)}");
        Console.WriteLine($"  extent         {world.Terrain.Bounds.Width} x {world.Terrain.Bounds.Height}");
        Console.WriteLine(
            $"  boundary       {(world.Config.EastWestPeriodic ? "east/west periodic" : "bounded")}");
        Console.WriteLine($"  measured       {Fields(world.Terrain.Capabilities)}");

        string? sea = LoweredSea(world.Config);
        if (sea is not null) Console.WriteLine($"  sea level      {sea}");

        // The fields no backend measured are modelled from elevation and latitude. Printing
        // them is the point of the capability flags: a world built on a bare heightmap should
        // say so rather than present six fields as if they were all observed. It has to be the
        // modelled set rather than Standard, or the summary claims lakes nobody synthesises.
        TerrainCapabilities modelled = TerrainFields.ModelledFor(world.Terrain.Capabilities);
        if (modelled != TerrainCapabilities.None)
        {
            Console.WriteLine($"  modelled       {Fields(modelled)}");
        }

        Console.WriteLine();
        Console.WriteLine("── History ──────────────────────────────");
        Console.WriteLine($"  years          {world.StartYear}–{world.EndYear}");
        Console.WriteLine($"  events         {world.Chronicle.Count:N0}");
        Console.WriteLine($"  civilizations  {activeCivs} standing, {fallenCivs} fallen{Shortfall(world)}");
        Console.WriteLine($"  settlements    {activeSettlements} active ({cities} cities), {abandoned} abandoned");
        Console.WriteLine($"  holy sites     {world.HolySites.Count} recorded");
        Console.WriteLine($"  trade routes   {activeRoutes} active, {world.TradeRoutes.Count} recorded");
        Console.WriteLine($"  figures        {world.Figures.Count} recorded, {living} living");
        Console.WriteLine($"  houses         {standingHouses} standing, {extinctHouses} died out");
        Console.WriteLine($"  regions        {world.Regions.Count}");
        Console.WriteLine();
        Console.WriteLine("── Terrain sampling ─────────────────────");
        Console.WriteLine(
            $"  simulation     {sampling.SimulationSamples:N0} samples " +
            $"(≈{sampling.EstimatedGameSecondsSimulation:F1}s in Vintage Story)");
        Console.WriteLine(
            $"  map raster     {sampling.RasterSamples:N0} samples " +
            $"(≈{sampling.EstimatedGameSecondsRaster:F1}s, presentation only)");
        Console.WriteLine();
        Console.WriteLine("── Output ───────────────────────────────");
        Console.WriteLine($"  elapsed        {run.Elapsed.TotalMilliseconds:N0} ms");
        Console.WriteLine($"  size           {written.DocumentBytes / 1024.0 / 1024.0:F2} MB");
        if (WorldFile.IsCompressed(path))
        {
            Console.WriteLine($"  on disk        {written.FileBytes / 1024.0 / 1024.0:F2} MB (gzip)");
        }

        Console.WriteLine($"  written        {path}");
    }

    /// <summary>
    /// Names the civilizations the world had no room for.
    /// </summary>
    /// <remarks>
    /// <see cref="WorldConfig.Validate"/> rejects a world too small to seat the request at all, but
    /// habitable land is a property of the seed rather than the size, so a legitimately wet or
    /// mountainous world still seats fewer than it was asked for. Silence there reads as a
    /// simulation that produced nothing, which sends the reader looking for a bug instead of a
    /// different seed.
    /// </remarks>
    private static string Shortfall(WorldState world)
    {
        int requested = world.Config.InitialCivilizations;
        int founded = world.Civilizations.Count;

        return founded < requested
            ? $" — {requested} requested, {founded} seated on habitable land"
            : string.Empty;
    }

    /// <summary>
    /// Says so when the noise world drowned and its sea was lowered (#350), so a reader comparing
    /// a seed's map with its neighbours knows why this one has a continent the field did not raise.
    /// </summary>
    /// <remarks>
    /// Re-derived rather than threaded out of the run: the choice is a pure function of seed, bounds
    /// and settings, and measuring it again reads noise, not terrain samples.
    /// </remarks>
    private static string? LoweredSea(WorldConfig config)
    {
        if (config.TerrainSource.Length > 0) return null;

        var sampler = new ProceduralTerrainSampler(
            config.Seed, config.Bounds, config.Terrain, config.EastWestPeriodic);

        return sampler.SeaLevelLowered
            ? string.Create(
                CultureInfo.InvariantCulture,
                $"lowered — the seed raised {sampler.NaturalLandFraction * 100:F1}% land of its own, " +
                $"so the sea was dropped until {ProceduralTerrainSampler.RecoveredLandFraction * 100:F0}% stood above it")
            : null;
    }

    private static string Backend(WorldConfig config) =>
        config.TerrainSource.Length == 0
            ? "procedural (Phase 1 noise)"
            : config.TerrainSource;

    private static string Fields(TerrainCapabilities capabilities) =>
        capabilities == TerrainCapabilities.None ? "none" : capabilities.ToString();

    /// <summary>
    /// Prints a spread of narrated events across the whole timespan.
    /// </summary>
    /// <remarks>
    /// Sampling evenly rather than taking the first N, because the opening years are all
    /// foundings and say nothing about whether the middle of a history reads well.
    /// </remarks>
    private static void PrintSampleEvents(HistoryRun run, int count)
    {
        IReadOnlyList<HistoryEvent> events = run.World.Chronicle.Events;
        if (events.Count == 0) return;

        Console.WriteLine();
        Console.WriteLine("── Chronicle sample ─────────────────────");

        int step = Math.Max(1, events.Count / count);
        for (int i = 0; i < events.Count && i / step < count; i += step)
        {
            HistoryEvent entry = events[i];
            Console.WriteLine($"  {entry.Year,5}  {run.World.Narrate(entry)}");
        }
    }

    private static void PrintUsage()
    {
        Console.WriteLine("Historia Extera — generate a procedural world history");
        Console.WriteLine();
        Console.WriteLine("usage: historia-extera [options]");
        Console.WriteLine();
        Console.WriteLine("  --seed <n>        master seed (default 1)");
        Console.WriteLine("  --years <n>       years to simulate (default 300)");
        Console.WriteLine("  --civs <n>        starting civilizations (default 8)");
        Console.WriteLine("  --size <n>        world side length in units (default 4096)");
        Console.WriteLine("  --east-west-periodic");
        Console.WriteLine("                    join the east and west edges for terrain and simulation");
        Console.WriteLine("  --raster <n>      map raster resolution per axis (default 256)");
        Console.WriteLine("  --out <path>      output file (default viewer/public/worlds/world.json);");
        Console.WriteLine("                    a path ending .gz is written gzipped");
        Console.WriteLine("  --continue <path> carry the world in this file on to --years years, instead of");
        Console.WriteLine("                    starting one; grows that file unless --out names another");
        Console.WriteLine("  --no-state        do not keep the .state.gz file that --continue needs");
        Console.WriteLine("  --controlled      report progress as JSON lines, and finish early with the years");
        Console.WriteLine("                    simulated so far when 'stop' is read from standard input");
        Console.WriteLine("  --pretty          indent the JSON (not the canonical form)");
        Console.WriteLine("  --sample <n>      print n narrated events (default 12, 0 to disable)");
        Console.WriteLine("  --fingerprint     print only the export digest, write nothing");
        Console.WriteLine("  --birth           print this seed's world and how it formed as JSON, simulate nothing");
        Console.WriteLine();
        Console.WriteLine("Phase 2 terrain — run a history over rasters from another generator:");
        Console.WriteLine();
        Console.WriteLine("  --terrain <path>  terrain manifest (JSON) to sample instead of noise;");
        Console.WriteLine("                    sets the world size and is recorded in the config hash");
        Console.WriteLine("  --emit-terrain <dir>");
        Console.WriteLine("                    bake this seed's noise world into a raster set and exit");
        Console.WriteLine("  --prehistory <file> inherit a Stone Age census on --terrain (supersedes --civs)");
        Console.WriteLine($"  --terrain-res <n> resolution per axis when baking (default {TerrainRasterBake.DefaultResolution})");
        Console.WriteLine();
        Console.WriteLine("Only a height layer is required. Any field no raster supplies is modelled");
        Console.WriteLine("from elevation and latitude, and left out of the declared capabilities.");
        Console.WriteLine();
        Console.WriteLine("Identical --seed and config always produce an identical file.");
    }
}

internal sealed class CliException : Exception
{
    public CliException(string message) : base(message)
    {
    }
}

internal sealed record CliOptions
{
    public ulong Seed { get; init; } = 1;

    public int Years { get; init; } = 300;

    public int Civilizations { get; init; } = 8;

    public int WorldSize { get; init; } = 4096;

    public bool EastWestPeriodic { get; init; }

    public int RasterResolution { get; init; } = 256;

    public string Output { get; init; } = Path.Combine("viewer", "public", "worlds", "world.json");

    public bool Pretty { get; init; }

    public int SampleEvents { get; init; } = 12;

    /// <summary>A world file to carry on instead of starting a new history.</summary>
    public string? Continue { get; init; }

    /// <summary>Whether to leave behind what <c>--continue</c> needs.</summary>
    public bool KeepState { get; init; } = true;

    /// <summary>Whether another program is driving this one.</summary>
    public bool Controlled { get; init; }

    public bool YearsGiven { get; init; }

    public bool OutputGiven { get; init; }

    /// <summary>Print only the export fingerprint. For regenerating the golden determinism file.</summary>
    public bool FingerprintOnly { get; init; }

    /// <summary>Print the world the seed makes and how it formed. Simulates nothing.</summary>
    public bool Birth { get; init; }

    /// <summary>Terrain manifest to run over, instead of Phase 1's noise sampler.</summary>
    public string? Terrain { get; init; }
    public string? Prehistory { get; init; }

    /// <summary>Directory to bake a raster set into. Simulates nothing.</summary>
    public string? EmitTerrain { get; init; }

    public int TerrainResolution { get; init; } = TerrainRasterBake.DefaultResolution;

    /// <summary>Whether <c>--size</c> was given, so a raster set silently overriding it can be flagged.</summary>
    public bool SizeGiven { get; init; }

    public static CliOptions Parse(string[] args)
    {
        var options = new CliOptions();

        for (int i = 0; i < args.Length; i++)
        {
            string flag = args[i];

            switch (flag)
            {
                case "--pretty":
                    options = options with { Pretty = true };
                    break;

                case "--fingerprint":
                    options = options with { FingerprintOnly = true };
                    break;

                case "--birth":
                    options = options with { Birth = true };
                    break;

                case "--east-west-periodic":
                    options = options with { EastWestPeriodic = true };
                    break;

                case "--continue":
                    options = options with { Continue = Next(args, ref i) };
                    break;

                case "--no-state":
                    options = options with { KeepState = false };
                    break;

                case "--controlled":
                    options = options with { Controlled = true };
                    break;

                case "--seed":
                    options = options with { Seed = ParseULong(flag, Next(args, ref i)) };
                    break;

                case "--years":
                    options = options with { Years = ParseInt(flag, Next(args, ref i)), YearsGiven = true };
                    break;

                case "--civs":
                    options = options with { Civilizations = ParseInt(flag, Next(args, ref i)) };
                    break;

                case "--size":
                    options = options with
                    {
                        WorldSize = ParseInt(flag, Next(args, ref i)),
                        SizeGiven = true,
                    };
                    break;

                case "--prehistory":
                    options = options with { Prehistory = Next(args, ref i) };
                    break;
                case "--terrain":
                    options = options with { Terrain = Next(args, ref i) };
                    break;

                case "--emit-terrain":
                    options = options with { EmitTerrain = Next(args, ref i) };
                    break;

                case "--terrain-res":
                    options = options with { TerrainResolution = ParseInt(flag, Next(args, ref i)) };
                    break;

                case "--raster":
                    options = options with { RasterResolution = ParseInt(flag, Next(args, ref i)) };
                    break;

                case "--sample":
                    options = options with { SampleEvents = ParseInt(flag, Next(args, ref i)) };
                    break;

                case "--out":
                    options = options with { Output = Next(args, ref i), OutputGiven = true };
                    break;

                default:
                    throw new CliException($"unknown option '{flag}'");
            }
        }

        return options;
    }

    private static string Next(string[] args, ref int i)
    {
        if (i + 1 >= args.Length) throw new CliException($"'{args[i]}' needs a value");
        return args[++i];
    }

    private static int ParseInt(string flag, string text) =>
        int.TryParse(text, NumberStyles.Integer, CultureInfo.InvariantCulture, out int value)
            ? value
            : throw new CliException($"'{flag}' needs a whole number, got '{text}'");

    private static ulong ParseULong(string flag, string text) =>
        ulong.TryParse(text, NumberStyles.Integer, CultureInfo.InvariantCulture, out ulong value)
            ? value
            : throw new CliException($"'{flag}' needs a non-negative whole number, got '{text}'");
}
