using System.Globalization;
using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace HistoryEngine.LocalServer;

/// <summary>
/// The beginning of a world file, which says what it is. Schema, seed, years and size all sit
/// before the map, so listing several large worlds never means reading their chronicles.
/// </summary>
public sealed partial record WorldHeader(
    long SchemaVersion, long? Seed, long? InitialCivilizations, long? Years, long? Size, bool? EastWestPeriodic,
    string? EngineVersion, string? Designation, string? WorldName, string? Kind, RunParams? Rerun, string? RerunReason)
{
    // The sentences of viewer/src/app/rerun.mjs, which the page shows as they are.
    public const string MissingRecipe =
        "This export has no supported generation recipe. Rerun the original CLI command or library invocation to create a new export.";
    public const string UnsafeSeed =
        "This seed exceeds the viewer’s safe integer range (0–9007199254740991). Use the CLI with the original seed from the JSON file.";

    public static WorldHeader Read(string path) => Parse(Encoding.UTF8.GetString(WorldFiles.Leading(path, 32 * 1024)));

    public static WorldHeader Parse(string text)
    {
        // Cut before the raster, so a number inside it cannot be mistaken for width or years.
        Match raster = RasterKey().Match(text);
        string prefix = raster.Success ? text[..raster.Index] : text;

        long schema = Int(prefix, "schemaVersion") ?? throw new InvalidDataException("schemaVersion is missing from the file header");

        // Meta comes before world. Parse the whole object instead of matching similar keys inside strings.
        Match world = WorldKey().Match(prefix);
        JsonObject? meta = world.Success ? JsonNode.Parse(prefix[..world.Index] + "}")?["meta"] as JsonObject : null;
        long? width = Int(prefix, "width");
        bool? periodic = Bool(prefix, "eastWestPeriodic");
        (RunParams? rerun, string? reason) = RerunSettings(meta, width, Int(prefix, "height"), periodic);

        Match planet = WorldObject().Match(prefix);
        return new WorldHeader(
            schema,
            RunParams.Whole(meta?["seed"]),
            RunParams.Whole((meta?["generation"] as JsonObject)?["initialCivilizations"]),
            Int(prefix, "yearsSimulated"),
            width,
            periodic,
            Text(prefix, "engineVersion"),
            Text(prefix, "designation"),
            planet.Success ? Text(prefix[planet.Index..], "name") : null,
            Kinds().Match(prefix) is { Success: true } kind ? kind.Groups[1].Value : null,
            rerun,
            reason);
    }

    /// <summary>What the generator needs to make this world again, or why it cannot.</summary>
    private static (RunParams?, string?) RerunSettings(JsonObject? meta, long? width, long? height, bool? periodic)
    {
        if (Number(meta?["seed"]) is not (>= 0 and long seed)) return (null, UnsafeSeed);
        if (meta!["generation"] is not JsonObject recipe || Number(recipe["version"]) != 1) return (null, MissingRecipe);
        if (recipe["unsupportedReason"] is JsonNode unsupported && unsupported.ToString() is { Length: > 0 } why) return (null, why);
        if (recipe["terrainSource"] is not JsonValue source || !source.TryGetValue(out string? terrain) || terrain != "")
        {
            return (null, "External terrain is required. Use the original CLI command and terrain files.");
        }

        long? years = Number(meta["yearsSimulated"]);
        long? civs = Number(recipe["initialCivilizations"]);
        foreach ((string name, long? value, long min, long max) in
            new[] { ("years", years, 1L, 5000L), ("civs", civs, 1, 64), ("size", width, 512, 8192) })
        {
            if (value is null || value < min || value > max)
            {
                return (null, $"The recorded {name} is outside the generator's supported range. Use the original CLI command or library invocation.");
            }
        }

        if (Number(meta["startYear"]) != 1 || height != width || width % 256 != 0 ||
            RunParams.Regions(width!.Value) < 16 * civs || periodic is null)
        {
            return (null, "The recorded world settings are not supported by the generator. Use the original CLI command or library invocation.");
        }

        bool ways = recipe["realWays"] is JsonValue flag && flag.TryGetValue(out bool on) && on;
        string features = FeatureChoice.Read(recipe["features"]);
        return (new RunParams(seed, years!.Value, civs!.Value, width.Value, periodic.Value, ways)
        {
            Features = features, Harshness = FeatureChoice.Harshness(recipe["seasonHarshness"], features),
            Growth = FeatureChoice.Growth(recipe["naturalGrowth"], features),
        }, null);
    }

    /// <summary>A JSON number, never text that looks like one.</summary>
    private static long? Number(JsonNode? value) =>
        value?.GetValueKind() == System.Text.Json.JsonValueKind.Number ? RunParams.Whole(value) : null;

    private static long? Int(string text, string name) =>
        Regex.Match(text, $"\"{name}\"\\s*:\\s*(-?[0-9]+)") is { Success: true } match ? RunParams.Whole(match.Groups[1].Value) : null;

    private static bool? Bool(string text, string name) =>
        Regex.Match(text, $"\"{name}\"\\s*:\\s*(true|false)") is { Success: true } match ? match.Groups[1].Value == "true" : null;

    private static string? Text(string text, string name) =>
        Regex.Match(text, $"\"{name}\"\\s*:\\s*\"([^\"]*)\"") is { Success: true } match ? match.Groups[1].Value : null;

    [GeneratedRegex("\"raster\"\\s*:")]
    private static partial Regex RasterKey();

    [GeneratedRegex(",\\s*\"world\"\\s*:")]
    private static partial Regex WorldKey();

    [GeneratedRegex("\"world\"\\s*:\\s*\\{")]
    private static partial Regex WorldObject();

    [GeneratedRegex("\"kind\"\\s*:\\s*\"(Planet|Moon)\"")]
    private static partial Regex Kinds();
}

/// <summary>Every world of a folder, newest first.</summary>
public static class WorldCatalog
{
    public static JsonArray List(string worlds)
    {
        if (!Directory.Exists(worlds)) return [];
        var files = new DirectoryInfo(worlds).EnumerateFiles().ToDictionary(f => f.Name, StringComparer.Ordinal);
        var listed = files.Values.Where(f => WorldFiles.IsWorld(f.Name))
            .AsParallel().Select(f => Inspect(f, files)).ToList();
        return [.. listed.OrderByDescending(w => (string?)w["modifiedAt"], StringComparer.Ordinal)
            .ThenBy(w => (string?)w["name"], StringComparer.Ordinal)];
    }

    private static JsonObject Inspect(FileInfo file, Dictionary<string, FileInfo> files)
    {
        var world = new JsonObject
        {
            ["name"] = file.Name,
            ["world"] = "worlds/" + file.Name,
            ["bytes"] = file.Length,
            ["modifiedAt"] = file.LastWriteTimeUtc.ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'", CultureInfo.InvariantCulture),
        };
        try
        {
            WorldHeader header = WorldHeader.Read(file.FullName);
            world["schemaVersion"] = header.SchemaVersion;
            world["engineVersion"] = header.EngineVersion;
            world["designation"] = header.Designation;
            world["worldName"] = header.WorldName;
            world["kind"] = header.Kind;
            world["seed"] = header.Seed;
            world["years"] = header.Years;
            world["initialCivilizations"] = header.InitialCivilizations;
            world["params"] = header.Rerun?.ToJson();
            world["rerunReason"] = header.RerunReason;
        }
        catch (Exception cause) when (cause is not OutOfMemoryException)
        {
            world["schemaVersion"] = null;
            world["params"] = null;
            world["rerunReason"] = WorldHeader.MissingRecipe;
            world["engineVersion"] = null;
            world["error"] = cause.Message;
        }

        if (WorldFiles.PlanetOf(file.Name) is string planet && files.ContainsKey(planet)) world["orogen"] = true;
        if (files.ContainsKey(WorldFiles.StateOf(file.Name))) world["resumable"] = true;
        return world;
    }
}
