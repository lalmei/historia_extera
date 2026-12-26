using System.Text.Json;
using System.Text.Json.Nodes;
using HistoryEngine.Peoples;
using HistoryEngine.Terrain;
using HistoryEngine.World;

namespace HistoryEngine.Cli;

/// <summary>
/// Looks through a folder of someone's own data and says what a history could be made from, for a page
/// that would otherwise have to ask for paths and flags.
/// </summary>
/// <remarks>
/// Everything found is really loaded, by the same code a run uses, so what this calls sound is what a
/// run accepts. Nothing is written, and one bad file never hides the good ones.
/// </remarks>
internal static class DataFolder
{
    private const int Deepest = 4;
    private const int MostFolders = 2000;
    private const int MostFinds = 40;

    /// <summary>A manifest is a page of JSON. Worlds and rasters end in the same way and are far larger.</summary>
    private const long LargestManifest = 256 * 1024;

    private static readonly JsonDocumentOptions Lenient = new()
    {
        CommentHandling = JsonCommentHandling.Skip,
        AllowTrailingCommas = true,
    };

    /// <param name="path">A folder to look through, or one terrain manifest.</param>
    public static JsonObject Inspect(string path)
    {
        string root = Path.GetFullPath(path);
        var packs = new JsonArray();
        var terrains = new JsonArray();
        var planets = new JsonArray();
        bool cut = false;

        if (File.Exists(root))
        {
            if (root.EndsWith(".orogen", StringComparison.OrdinalIgnoreCase)) planets.Add(Planet(root));
            else terrains.Add(Terrain(root));
        }
        else if (Directory.Exists(root))
        {
            var waiting = new Queue<(string Folder, int Depth)>();
            waiting.Enqueue((root, 0));
            int seen = 0;
            while (waiting.TryDequeue(out (string Folder, int Depth) at))
            {
                if (++seen > MostFolders || packs.Count + terrains.Count + planets.Count >= MostFinds)
                {
                    cut = true;
                    break;
                }

                string[] files, folders;
                try
                {
                    files = Sorted(Directory.GetFiles(at.Folder));
                    folders = Sorted(Directory.GetDirectories(at.Folder));
                }
                catch (Exception cause) when (cause is IOException or UnauthorizedAccessException)
                {
                    continue; // Not the reader's to open. The rest still is.
                }

                bool pack = files.Any(static file => Path.GetFileName(file) == PeoplePack.FileName);
                if (pack) packs.Add(Pack(at.Folder));
                foreach (string file in files)
                {
                    if (file.EndsWith(".orogen", StringComparison.OrdinalIgnoreCase)) planets.Add(Planet(file));
                    else if (!pack && IsManifest(file)) terrains.Add(Terrain(file));
                }

                // A pack's own folders hold its histories and name lists, and nothing else to find.
                if (pack) continue;
                foreach (string folder in folders)
                {
                    if (!Enters(folder)) continue;
                    if (at.Depth < Deepest) waiting.Enqueue((folder, at.Depth + 1));
                    else cut = true;
                }
            }
        }
        else
        {
            throw new CliException($"there is no folder at '{path}'");
        }

        return new JsonObject
        {
            ["folder"] = root, ["packs"] = packs, ["terrains"] = terrains, ["planets"] = planets, ["cut"] = cut,
        };
    }

    private static string[] Sorted(string[] paths)
    {
        Array.Sort(paths, StringComparer.OrdinalIgnoreCase);
        return paths;
    }

    /// <summary>Not into links, which may lead back, nor into what a program keeps for itself.</summary>
    private static bool Enters(string folder)
    {
        string name = Path.GetFileName(folder);
        return !name.StartsWith('.') && name != "node_modules" &&
            (File.GetAttributes(folder) & (FileAttributes.ReparsePoint | FileAttributes.System)) == 0;
    }

    private static bool IsManifest(string file)
    {
        if (!file.EndsWith(".json", StringComparison.OrdinalIgnoreCase)) return false;
        try
        {
            if (new FileInfo(file).Length > LargestManifest) return false;
            using JsonDocument read = JsonDocument.Parse(File.ReadAllBytes(file), Lenient);
            return read.RootElement.ValueKind == JsonValueKind.Object &&
                Has(read.RootElement, "worldSize") && Has(read.RootElement, "height");
        }
        catch (Exception cause) when (cause is IOException or UnauthorizedAccessException or JsonException)
        {
            return false;
        }

        // The loader takes the names in any case, so this must too. A world has neither at its root.
        static bool Has(JsonElement from, string name) =>
            from.EnumerateObject().Any(field => field.Name.Equals(name, StringComparison.OrdinalIgnoreCase));
    }

    private static JsonObject Pack(string folder)
    {
        JsonObject found = Found(folder);
        try
        {
            PeoplePack pack = PeoplePack.Load(folder);
            if (pack.Name is not null) found["name"] = pack.Name;
            found["digest"] = pack.Digest;
            found["realms"] = new WorldConfig().WithPeoples(pack).InitialCivilizations;
            found["peoples"] = new JsonArray([.. pack.Peoples.Select(static people => (JsonNode)new JsonObject
            {
                ["name"] = people.Name,
                ["facts"] = people.History?.Facts.Count ?? 0,
                ["eras"] = people.History?.Eras.Count ?? 0,
                ["faith"] = people.Faith is not null,
            })]);
            found["schedule"] = pack.Schedule.Count;
            found["trades"] = pack.Trades is not null;
            found["origins"] = pack.Before is not null;
            if (Oldest(pack) is int oldest) found["oldest"] = oldest;
            if (pack.Ending is not null) found["ending"] = pack.Ending.Name;
        }
        catch (Exception cause) when (IsFault(cause))
        {
            Blame(found, cause);
        }

        return found;
    }

    /// <summary>
    /// How many years before the end the written history starts, and so how long a run has to be to
    /// hold all of it. A tale may be told of any age, so only what is dated as having happened counts.
    /// </summary>
    private static int? Oldest(PeoplePack pack) => pack.Peoples
        .SelectMany(static people => (people.History?.Eras.Select(static era => era.From) ?? [])
            .Concat(people.History?.Facts.Where(static fact => fact.Kind >= FactKind.Ruler).Select(static fact => fact.First) ?? []))
        .Concat(pack.Schedule.Select(static one => (int?)one.First))
        .Min() is int first and < 0 ? -first : null;

    private static JsonObject Terrain(string manifest)
    {
        JsonObject found = Found(manifest);
        found["name"] = Path.GetFileName(Path.GetDirectoryName(manifest)) + "/" + Path.GetFileName(manifest);
        try
        {
            RasterTerrainSampler terrain = RasterTerrainSampler.Load(manifest);
            found["digest"] = terrain.Digest;
            found["size"] = terrain.Bounds.Width;
            found["layers"] = new JsonArray([.. Enum.GetValues<TerrainCapabilities>()
                .Where(one => one != 0 && int.PopCount((int)one) == 1 && terrain.Capabilities.HasFlag(one))
                .Select(static one => (JsonNode)one.ToString())]);
            if (terrain.EastWestPeriodic is bool joined) found["eastWestPeriodic"] = joined;
        }
        catch (Exception cause) when (IsFault(cause))
        {
            Blame(found, cause);
        }

        return found;
    }

    private static JsonObject Planet(string file)
    {
        JsonObject found = Found(file);
        found["bytes"] = new FileInfo(file).Length;
        return found;
    }

    private static JsonObject Found(string path) => new() { ["path"] = path, ["name"] = Path.GetFileName(path) };

    /// <summary>What is wrong, and on which line when the file is not even readable JSON.</summary>
    private static void Blame(JsonObject found, Exception cause)
    {
        found["error"] = cause.Message;
        if ((cause as JsonException ?? cause.InnerException as JsonException)?.LineNumber is long line) found["line"] = line + 1;
    }

    /// <summary>A mistake in the files, told to their author. Anything else is a fault of this program.</summary>
    private static bool IsFault(Exception cause) =>
        cause is InvalidOperationException or IOException or UnauthorizedAccessException or JsonException
            or FormatException or InvalidDataException or ArgumentException or NotSupportedException;
}
