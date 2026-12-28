using System.IO.Compression;
using System.Reflection;
using System.Text.Json;
using HistoryEngine.Core;
using HistoryEngine.Events;
using HistoryEngine.Naming;
using HistoryEngine.Terrain;
using HistoryEngine.World;

namespace HistoryEngine.Serialization;

/// <summary>Thrown when a history has no saved state this engine can pick up from.</summary>
public sealed class StateUnavailableException : Exception
{
    public StateUnavailableException(string message, Exception? inner = null) : base(message, inner)
    {
    }
}

/// <summary>
/// The bookmark kept beside a world file so its history can be continued.
/// </summary>
/// <remarks>
/// <para><b>Holds only what the world file does not.</b> The chronicle and the yearly series are
/// read back from the export, which already has them exactly. The entities are stored again
/// because the export rounds their numbers for reading, and a simulation resumed from a rounded
/// number is a different simulation.</para>
///
/// <para><b>Good for the build that wrote it and no other.</b> A different engine would continue
/// the history under different rules, giving a world that no seed reproduces. The module's own
/// version id decides, not the release number, because most changes to the rules happen between
/// releases. When it does not match the caller is told why and can run the seed again from the
/// first year, which is always correct and only slower.</para>
///
/// <para><b>And only for the world file it was written with</b>, which is checked by digest of the
/// chronicle. The two are separate files and nothing stops one being replaced without the
/// other.</para>
/// </remarks>
public static class WorldStateFile
{
    private const string Magic = "historia-state-1";

    /// <summary>
    /// What a resumed world works out again instead of being told.
    /// </summary>
    /// <remarks>
    /// Everything on <see cref="WorldState"/> that is not named here is saved, so a new field is
    /// kept unless somebody decides otherwise. Each of these is either a pure function of the
    /// settings, a cache or index that refills itself when asked, or read back from the export.
    /// </remarks>
    private static readonly string[] Rebuilt =
    {
        "<Config>k__BackingField",
        "<Terrain>k__BackingField",
        "<Names>k__BackingField",
        "<Flavour>k__BackingField",
        "<Harvest>k__BackingField",
        "<Chronicle>k__BackingField",
        "<Series>k__BackingField",
        "_livingFigures",
        "_roadbed",
        "_wayfinder",
        "_routeGraph",
        "_routeGraphYear",
        "_reach",
        "_reachYear",
        "_seasonPlaces",
    };

    private static readonly string EngineBuild =
        typeof(WorldStateFile).Module.ModuleVersionId.ToString("N");

    /// <summary>Where the state for a world file is kept: beside it, under the same name.</summary>
    public static string PathFor(string worldPath)
    {
        string stem = WorldFile.IsCompressed(worldPath)
            ? worldPath[..^WorldFile.CompressedExtension.Length]
            : worldPath;
        if (stem.EndsWith(".json", StringComparison.OrdinalIgnoreCase)) stem = stem[..^".json".Length];
        return stem + ".state.gz";
    }

    /// <summary>Saves where a finished run stands. Returns the bytes written.</summary>
    internal static long Write(
        string path, WorldState world, ITerrainSampler ground, long simulationSamples, long[] sampledPlaces)
    {
        var raster = ground as RasterTerrainSampler;
        if (raster is null && world.Config.TerrainSource.Length > 0)
        {
            throw new NotSupportedException(
                $"Terrain from '{world.Config.TerrainSource}' cannot be saved with a run.");
        }

        return WorldFile.Write(path, CompressionLevel.Optimal, stream =>
        {
            var writer = new StateGraph.Writer(stream);
            writer.Write(Magic);
            writer.Write(EngineBuild);
            writer.Write(WorldExporter.EngineVersion);
            writer.Write(world.Config);
            writer.Write(world.Chronicle.Count);
            writer.Write(DigestOf(world.Chronicle));
            writer.Write(simulationSamples);
            writer.Write(sampledPlaces);
            writer.Write<byte[]?>(raster?.Manifest);
            writer.Write<DetMap<string, byte[]>?>(raster?.LayerFiles);
            writer.Fields(world, SavedFields());
            writer.Flush();
        }).FileBytes;
    }

    /// <summary>
    /// Rebuilds the world a file left off at, ready to simulate its next year.
    /// </summary>
    internal static WorldState Read(string worldPath, out CountingTerrainSampler counter)
    {
        string path = PathFor(worldPath);
        if (!File.Exists(path))
        {
            throw new StateUnavailableException("no saved state was kept with this world");
        }

        try
        {
            using Stream stream = WorldFile.OpenRead(path);
            return Read(worldPath, new StateGraph.Reader(stream), out counter);
        }
        catch (Exception ex) when (
            ex is InvalidDataException or EndOfStreamException or JsonException or FormatException
                or ArgumentException or InvalidCastException or OverflowException)
        {
            throw new StateUnavailableException("the saved state is damaged", ex);
        }
    }

    private static WorldState Read(
        string worldPath, StateGraph.Reader reader, out CountingTerrainSampler counter)
    {
        if (reader.Read<string>() != Magic)
        {
            throw new StateUnavailableException("the saved state is in a format this engine does not read");
        }

        string build = reader.Read<string>();
        string version = reader.Read<string>();
        if (build != EngineBuild)
        {
            throw new StateUnavailableException(
                version == WorldExporter.EngineVersion
                    ? "the saved state was written by a different build of this engine"
                    : $"the saved state was written by engine {version}, and this is {WorldExporter.EngineVersion}");
        }

        WorldConfig config = reader.Read<WorldConfig>();
        int events = reader.Read<int>();
        ulong digest = reader.Read<ulong>();
        long samples = reader.Read<long>();
        long[] places = reader.Read<long[]>();
        byte[]? manifest = reader.Read<byte[]?>();
        DetMap<string, byte[]>? layers = reader.Read<DetMap<string, byte[]>?>();

        ITerrainSampler ground = manifest is null
            ? new ProceduralTerrainSampler(
                config.Seed, config.Bounds, config.Terrain, config.EastWestPeriodic)
            : RasterTerrainSampler.Load("the saved terrain", manifest, file => layers![file]);

        counter = new CountingTerrainSampler(ground);
        var atlas = new TerrainAtlas(
            counter, config.TerrainStride, config.HydrologyStride, config.EastWestPeriodic);
        atlas.Restore(places);
        counter.ContinueFrom(samples);

        var world = new WorldState(
            config, atlas, new Pcg32(config.Seed), new MarkovNameGenerator(config.Seed));
        reader.Fields(world, SavedFields());

        ReadRecord(worldPath, world);
        if (world.Chronicle.Count != events || DigestOf(world.Chronicle) != digest)
        {
            throw new StateUnavailableException(
                "the saved state belongs to a different copy of this world");
        }

        return world;
    }

    /// <summary>Takes the chronicle and the yearly series back out of the export.</summary>
    private static void ReadRecord(string worldPath, WorldState world)
    {
        // The same few dozen keys and ids of text, a quarter of a million times over.
        var pool = new Dictionary<string, string>(StringComparer.Ordinal);
        string Pooled(string text)
        {
            if (pool.TryGetValue(text, out string? kept)) return kept;
            pool.Add(text, text);
            return text;
        }

        WorldReader.Read(
            worldPath,
            new[] { "events", "series" },
            (string section, ref Utf8JsonReader json) =>
            {
                if (section == "series")
                {
                    ExportSeries series = JsonSerializer.Deserialize<ExportSeries>(ref json, Json.Compact)!;
                    world.Series.Restore(
                        series.Entity,
                        new Measure(
                            Pooled(series.Metric),
                            Pooled(series.Group),
                            Enum.Parse<MeasureUnit>(series.Unit)),
                        series.FromYear,
                        series.Values ?? Array.Empty<double>());
                    return true;
                }

                ExportEvent entry = JsonSerializer.Deserialize<ExportEvent>(ref json, Json.Compact)!;
                DetMap<string, string>? data = null;
                if (entry.Data is not null)
                {
                    data = new DetMap<string, string>();
                    foreach (KeyValuePair<string, string> pair in entry.Data) // det:ok — DetMap sorts
                    {
                        data[Pooled(pair.Key)] = Pooled(pair.Value);
                    }
                }

                world.Chronicle.Restore(new HistoryEvent(
                    entry.Id,
                    entry.Year,
                    entry.Kind,
                    entry.Subject ?? EntityId.None,
                    entry.Object ?? EntityId.None,
                    entry.Location ?? EntityId.None,
                    entry.Extra,
                    data)
                {
                    Day = entry.Day,
                    Significance = entry.Significance,
                });
                return true;
            });
    }

    private static ulong DigestOf(Chronicle chronicle)
    {
        ulong digest = Hash.OfString("chronicle");
        foreach (HistoryEvent entry in chronicle.Events)
        {
            digest = Hash.Combine(digest, Hash.OfString(entry.Signature()));
        }

        return digest;
    }

    private static IEnumerable<FieldInfo> SavedFields()
    {
        foreach (FieldInfo field in StateGraph.FieldsOf(typeof(WorldState)))
        {
            if (Array.IndexOf(Rebuilt, field.Name) < 0) yield return field;
        }
    }
}
